import crypto from 'node:crypto';
import { config } from '../config';

const GRAPH_API_BASE = 'https://graph.facebook.com/v21.0';

async function readErrorBody(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 400);
  } catch {
    return '';
  }
}

export function verifyWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  appSecret: string
): boolean {
  if (!appSecret) return true;
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }

  const expected =
    'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');

  const sigBuf = Buffer.from(signatureHeader, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export async function downloadWhatsappMedia(
  mediaId: string,
  options?: { token?: string; fetchFn?: typeof fetch }
): Promise<{ buffer: Buffer; mimeType: string }> {
  const token = (options?.token ?? config.whatsappToken).trim();
  if (!token) {
    throw new Error('WHATSAPP_TOKEN is not configured');
  }
  const fetchFn = options?.fetchFn ?? fetch;

  const metaRes = await fetchFn(`${GRAPH_API_BASE}/${encodeURIComponent(mediaId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!metaRes.ok) {
    throw new Error(`Failed to fetch media metadata (${metaRes.status})`);
  }

  const meta = (await metaRes.json()) as { url?: string; mime_type?: string };
  if (!meta.url) {
    throw new Error('Media metadata missing download URL');
  }

  const mediaRes = await fetchFn(meta.url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!mediaRes.ok) {
    throw new Error(`Failed to download media bytes (${mediaRes.status})`);
  }

  const arrayBuffer = await mediaRes.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    mimeType: meta.mime_type || 'audio/ogg',
  };
}

export async function sendWhatsappTextMessage(
  to: string,
  text: string,
  options?: { token?: string; phoneNumberId?: string; fetchFn?: typeof fetch }
): Promise<boolean> {
  const token = (options?.token ?? config.whatsappToken).trim();
  const phoneNumberId = (options?.phoneNumberId ?? config.whatsappPhoneNumberId).trim();
  if (!token || !phoneNumberId) {
    return false;
  }
  const fetchFn = options?.fetchFn ?? fetch;

  const res = await fetchFn(`${GRAPH_API_BASE}/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: text },
    }),
  });

  if (!res.ok) {
    const detail = await readErrorBody(res);
    console.warn(`[WhatsApp] Failed to send reply (${res.status}): ${detail}`);
    return false;
  }
  return true;
}

export async function sendWhatsappTypingIndicator(
  messageId: string,
  options?: { token?: string; phoneNumberId?: string; fetchFn?: typeof fetch }
): Promise<boolean> {
  const token = (options?.token ?? config.whatsappToken).trim();
  const phoneNumberId = (options?.phoneNumberId ?? config.whatsappPhoneNumberId).trim();
  if (!token || !phoneNumberId || !messageId.trim()) {
    return false;
  }
  const fetchFn = options?.fetchFn ?? fetch;

  try {
    const res = await fetchFn(`${GRAPH_API_BASE}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: messageId,
        typing_indicator: { type: 'text' },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function uploadWhatsappMedia(
  buffer: Buffer,
  mimeType: string,
  filename: string,
  options?: { token?: string; phoneNumberId?: string; fetchFn?: typeof fetch }
): Promise<string | null> {
  const token = (options?.token ?? config.whatsappToken).trim();
  const phoneNumberId = (options?.phoneNumberId ?? config.whatsappPhoneNumberId).trim();
  if (!token || !phoneNumberId) {
    return null;
  }
  const fetchFn = options?.fetchFn ?? fetch;

  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mimeType);
  form.append('file', new Blob([new Uint8Array(buffer)], { type: mimeType }), filename);

  const res = await fetchFn(`${GRAPH_API_BASE}/${encodeURIComponent(phoneNumberId)}/media`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });

  if (!res.ok) {
    const detail = await readErrorBody(res);
    console.warn(`[WhatsApp] Failed to upload media (${res.status}): ${detail}`);
    return null;
  }
  const json = (await res.json()) as { id?: string };
  return json.id ?? null;
}

export async function sendWhatsappAudioMessage(
  to: string,
  mediaId: string,
  options?: { token?: string; phoneNumberId?: string; fetchFn?: typeof fetch }
): Promise<boolean> {
  const token = (options?.token ?? config.whatsappToken).trim();
  const phoneNumberId = (options?.phoneNumberId ?? config.whatsappPhoneNumberId).trim();
  if (!token || !phoneNumberId) {
    return false;
  }
  const fetchFn = options?.fetchFn ?? fetch;

  const res = await fetchFn(`${GRAPH_API_BASE}/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'audio',
      audio: { id: mediaId },
    }),
  });

  if (!res.ok) {
    const detail = await readErrorBody(res);
    console.warn(`[WhatsApp] Failed to send audio reply (${res.status}): ${detail}`);
    return false;
  }
  return true;
}
