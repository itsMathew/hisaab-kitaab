package com.hisaabkitaab.reader.audio

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import android.util.Base64
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.File

data class RecordedAudio(
    val base64: String,
    val mimeType: String,
    val filename: String
)

class VoiceRecorder(private val context: Context) {
    private var recorder: MediaRecorder? = null
    private var outputFile: File? = null
    private var monitorJob: Job? = null
    private var startedAtMs: Long = 0L

    var isRecording: Boolean = false
        private set

    fun start(
        scope: CoroutineScope,
        onAmplitude: (Float) -> Unit,
        onAutoStop: () -> Unit
    ): Boolean {
        if (isRecording) return false
        val file = File(context.cacheDir, "voice_${System.currentTimeMillis()}.m4a")
        outputFile = file

        return try {
            val mr = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(context)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }
            mr.setAudioSource(MediaRecorder.AudioSource.MIC)
            mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            mr.setAudioSamplingRate(16000)
            mr.setAudioEncodingBitRate(32000)
            mr.setOutputFile(file.absolutePath)
            mr.prepare()
            mr.start()

            recorder = mr
            isRecording = true
            startedAtMs = System.currentTimeMillis()

            monitorJob = scope.launch(Dispatchers.Main) {
                var heardSpeech = false
                var silenceMs = 0L
                while (isActive && isRecording) {
                    val rawAmp = try {
                        recorder?.maxAmplitude ?: 0
                    } catch (_: Exception) {
                        0
                    }
                    val norm = (rawAmp / 16000f).coerceIn(0f, 1f)
                    onAmplitude(norm)

                    if (rawAmp > 900) {
                        heardSpeech = true
                        silenceMs = 0L
                    } else if (heardSpeech) {
                        silenceMs += 100L
                    }

                    val elapsed = System.currentTimeMillis() - startedAtMs
                    if ((heardSpeech && silenceMs >= 2000L) || elapsed >= 28000L) {
                        onAutoStop()
                        break
                    }
                    delay(100L)
                }
            }
            true
        } catch (_: Exception) {
            cleanup()
            false
        }
    }

    fun stop(): RecordedAudio? {
        if (!isRecording) return null
        val durationMs = System.currentTimeMillis() - startedAtMs
        monitorJob?.cancel()
        monitorJob = null
        try {
            recorder?.stop()
        } catch (_: Exception) {
            // Ignore short-recording stop errors
        }
        try {
            recorder?.release()
        } catch (_: Exception) {
        }
        recorder = null
        isRecording = false

        val file = outputFile
        outputFile = null
        if (file == null || !file.exists() || durationMs < 450L || file.length() < 400L) {
            file?.delete()
            return null
        }

        val bytes = file.readBytes()
        file.delete()
        val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
        return RecordedAudio(
            base64 = b64,
            mimeType = "audio/mp4",
            filename = "voice.m4a"
        )
    }

    fun cleanup() {
        monitorJob?.cancel()
        monitorJob = null
        try {
            recorder?.release()
        } catch (_: Exception) {
        }
        recorder = null
        isRecording = false
        outputFile?.delete()
        outputFile = null
    }
}
