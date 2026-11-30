import { Express, Request, Response } from 'express';
import { config } from '../config';
import { Language } from '../i18n/types';
import { defaultSarvamTts } from '../tts/sarvam';
import {
  downloadWhatsappMedia,
  sendWhatsappAudioMessage,
  sendWhatsappTextMessage,
  sendWhatsappTypingIndicator,
  uploadWhatsappMedia,
  verifyWebhookSignature,
} from './cloudApi';
import { handleIncomingAudioMessage, handleIncomingTextMessage } from './handler';

export interface RequestWithRawBody extends Request {
  rawBody?: Buffer;
}

interface WhatsappWebhookMessage {
  id?: string;
  from?: string;
  type?: string;
  text?: { body?: string };
  audio?: { id?: string; mime_type?: string };
}

interface WhatsappWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: WhatsappWebhookMessage[];
      };
    }>;
  }>;
}

export async function processWebhookPayload(
  payload: WhatsappWebhookPayload,
  deps?: {
    downloadMedia?: typeof downloadWhatsappMedia;
    sendText?: typeof sendWhatsappTextMessage;
    sendTyping?: typeof sendWhatsappTypingIndicator;
    uploadMedia?: typeof uploadWhatsappMedia;
    sendAudio?: typeof sendWhatsappAudioMessage;
    synthesizeTts?: (input: { text: string; language: Language }) => Promise<{
      audioBuffer: Buffer;
      mimeType: string;
    }>;
  }
): Promise<Array<{ to: string; reply: string; voiceSent?: boolean }>> {
  const downloadFn = deps?.downloadMedia ?? downloadWhatsappMedia;
  const sendFn = deps?.sendText ?? sendWhatsappTextMessage;
  const typingFn = deps?.sendTyping ?? sendWhatsappTypingIndicator;
  const uploadFn = deps?.uploadMedia ?? uploadWhatsappMedia;
  const sendAudioFn = deps?.sendAudio ?? sendWhatsappAudioMessage;
  const ttsFn =
    deps?.synthesizeTts ??
    (defaultSarvamTts.isConfigured()
      ? (input) => defaultSarvamTts.synthesize(input)
      : undefined);
  const replies: Array<{ to: string; reply: string; voiceSent?: boolean }> = [];

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const msg of change.value?.messages ?? []) {
        const from = msg.from?.trim();
        if (!from) continue;

        let botReplyText: string | null = null;
        let extraMessages: string[] = [];
        let replyLanguage: Language = 'hi';
        const isVoiceMessage = msg.type === 'audio' && Boolean(msg.audio?.id);

        if (msg.id && ((msg.type === 'text' && msg.text?.body) || isVoiceMessage)) {
          void typingFn(msg.id).catch(() => false);
        }

        if (msg.type === 'text' && msg.text?.body) {
          const result = await handleIncomingTextMessage({
            userId: from,
            text: msg.text.body,
          });
          botReplyText = result.reply;
          extraMessages = result.extraMessages ?? [];
          replyLanguage = result.language;
        } else if (isVoiceMessage && msg.audio?.id) {
          try {
            const media = await downloadFn(msg.audio.id);
            const result = await handleIncomingAudioMessage({
              userId: from,
              audioBuffer: media.buffer,
              mimeType: msg.audio.mime_type || media.mimeType,
              filename: 'whatsapp-voice.ogg',
            });
            botReplyText = result.reply;
            extraMessages = result.extraMessages ?? [];
            replyLanguage = result.language;
          } catch (err) {
            console.warn(
              `[WhatsApp] Audio download failed: ${err instanceof Error ? err.message : 'unknown'}`
            );
            botReplyText = "I couldn't download that voice note. Please send text.";
          }
        }

        if (botReplyText) {
          let voiceSent = false;
          await sendFn(from, botReplyText);
          for (const extra of extraMessages) {
            await sendFn(from, extra);
          }

          const shouldSendVoice =
            config.ttsMode !== 'none' && (isVoiceMessage || config.ttsMode === 'all');
          if (shouldSendVoice && ttsFn) {
            try {
              const synth = await ttsFn({ text: botReplyText, language: replyLanguage });
              const mediaId = await uploadFn(
                synth.audioBuffer,
                synth.mimeType,
                'hisaab-reply.mp3'
              );
              if (mediaId) {
                voiceSent = await sendAudioFn(from, mediaId);
              }
            } catch (err) {
              console.warn(
                `[WhatsApp] Voice reply failed: ${err instanceof Error ? err.message : 'unknown'}`
              );
            }
          }

          replies.push({ to: from, reply: botReplyText, voiceSent });
        }
      }
    }
  }

  return replies;
}

export function registerWebhookRoutes(app: Express): void {
  app.get('/webhook', (req: Request, res: Response) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (
      mode === 'subscribe' &&
      config.verifyToken &&
      token === config.verifyToken &&
      typeof challenge === 'string'
    ) {
      res.status(200).send(challenge);
      return;
    }

    res.sendStatus(403);
  });

  app.post('/webhook', async (req: RequestWithRawBody, res: Response) => {
    if (config.appSecret) {
      const sig = req.header('x-hub-signature-256');
      const raw = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
      if (!verifyWebhookSignature(raw, sig, config.appSecret)) {
        res.sendStatus(401);
        return;
      }
    }

    const payload = (req.body ?? {}) as WhatsappWebhookPayload;
    await processWebhookPayload(payload);
    res.status(200).send('EVENT_RECEIVED');
  });
}
