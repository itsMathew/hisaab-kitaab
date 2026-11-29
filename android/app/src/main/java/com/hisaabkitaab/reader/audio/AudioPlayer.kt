package com.hisaabkitaab.reader.audio

import android.content.Context
import android.media.MediaPlayer
import android.util.Base64
import java.io.File

class AudioPlayer(private val context: Context) {
    private var player: MediaPlayer? = null
    private var tempFile: File? = null

    fun playBase64Mp3(
        base64: String,
        onStart: () -> Unit,
        onComplete: () -> Unit
    ) {
        stop()
        try {
            val bytes = Base64.decode(base64, Base64.DEFAULT)
            val file = File(context.cacheDir, "reply_${System.currentTimeMillis()}.mp3")
            file.writeBytes(bytes)
            tempFile = file

            val mp = MediaPlayer()
            mp.setDataSource(file.absolutePath)
            mp.setOnPreparedListener {
                onStart()
                it.start()
            }
            mp.setOnCompletionListener {
                stop()
                onComplete()
            }
            mp.setOnErrorListener { _, _, _ ->
                stop()
                onComplete()
                true
            }
            mp.prepareAsync()
            player = mp
        } catch (_: Exception) {
            stop()
            onComplete()
        }
    }

    fun stop() {
        try {
            player?.stop()
        } catch (_: Exception) {
        }
        try {
            player?.release()
        } catch (_: Exception) {
        }
        player = null
        tempFile?.delete()
        tempFile = null
    }
}
