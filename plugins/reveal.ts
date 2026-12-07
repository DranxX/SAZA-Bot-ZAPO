// By DranxX Creative
/**
 * `.rvo` / `.reveal` / `.resend` — re-send quoted (view-once) media as a normal
 * message.
 *
 * View-once media reaches a linked device without a usable descriptor, so the
 * handler tries the quoted copy, then the snapshot captured at arrival, then a
 * media retry receipt asking the sender's phone to re-upload. When nothing is
 * recoverable it replies the honest linked-device notice instead of a raw
 * download error.
 *
 * Gate: WhatsApp only delivers view-once media descriptors to phone-class
 * sessions. A web-class session sees the placeholder only, so the command is
 * hidden there — see lib/clientmode.ts and config `pairClient`.
 */
import type { Plugin } from '../src/lib/types.ts';
import { logTag } from '../src/lib/logger.ts';
import { lookup as lookupMedia } from '../src/lib/mediaCache.ts';
import { rvoAvailable } from '../src/lib/clientmode.ts';

const RETRY_TIMEOUT_MS = 15_000;

const VIEW_ONCE_NOTICE =
  '⚠️ Media sekali lihat ini memang nggak dikirim WhatsApp ke perangkat tertaut (bot) — cuma penanda kosong yang sampai, jadi nggak ada yang bisa di-download. Bisa dibukanya tetap di HP penerima.';

/** Media fields that can be downloaded and re-sent. */
const MEDIA_KEYS = [
  'imageMessage',
  'videoMessage',
  'audioMessage',
  'stickerMessage',
  'documentMessage',
  'ptvMessage',
] as const;

/** Strips wrapper layers that hide the real media payload. */
function unwrap(message: any): any | null {
  let cur = message;
  for (let depth = 0; depth < 6 && cur; depth++) {
    if (MEDIA_KEYS.some((key) => cur[key])) return cur;
    cur =
      cur.viewOnceMessage?.message ??
      cur.viewOnceMessageV2?.message ??
      cur.viewOnceMessageV2Extension?.message ??
      cur.ephemeralMessage?.message ??
      cur.documentWithCaptionMessage?.message ??
      cur.lottieStickerMessage?.message ??
      null;
  }
  return cur ?? null;
}

/** First media payload present in an unwrapped message. */
function mediaPayload(message: any): { key: (typeof MEDIA_KEYS)[number]; payload: any } | null {
  for (const key of MEDIA_KEYS) {
    if (message?.[key]) return { key, payload: message[key] };
  }
  return null;
}

/** Sound-sticker audio: a sticker may embed a nested audioMessage. */
function stickerAudio(message: any): any | null {
  return message?.stickerMessage?.audioMessage ?? null;
}

/** Downloads one media descriptor, asking for a re-upload when needed. */
async function downloadWithRetry(sock: any, message: any, key: string, payload: any): Promise<Buffer | null> {
  const source = { [key]: payload };
  try {
    const bytes = await sock.message.downloadBytes(source);
    if (bytes?.length) return Buffer.from(bytes);
  } catch (err: any) {
    logTag('RVO', `download failed for ${key}: ${err.message}`);
  }
  if (!payload?.mediaKey?.length) return null;

  try {
    const retry = await sock.message.requestMediaReupload({
      messageId: message.quoted?.key?.id ?? '',
      chatJid: message.chat,
      mediaKey: payload.mediaKey,
      fromMe: !!message.quoted?.key?.fromMe,
      participant: message.quoted?.participant,
      timeoutMs: RETRY_TIMEOUT_MS,
    });
    if (retry?.result !== 'success' || !retry.directPath) {
      logTag('RVO', `retry refused: ${retry?.result}`);
      return null;
    }
    const bytes = await sock.message.downloadBytes({
      [key]: { ...payload, directPath: retry.directPath },
    });
    return bytes?.length ? Buffer.from(bytes) : null;
  } catch (err: any) {
    logTag('RVO', `retry failed: ${err.message}`);
    return null;
  }
}

/** Re-sends the recovered bytes as a normal message. */
async function resend(sock: any, chat: string, key: string, payload: any, data: Buffer): Promise<void> {
  const mimetype = payload?.mimetype || 'application/octet-stream';
  switch (key) {
    case 'imageMessage':
      await sock.message.send(chat, { type: 'image', media: data, mimetype });
      return;
    case 'videoMessage':
    case 'ptvMessage':
      await sock.message.send(chat, { type: 'video', media: data, mimetype });
      return;
    case 'audioMessage':
      await sock.message.send(chat, { type: 'audio', media: data, mimetype });
      return;
    case 'stickerMessage':
      await sock.message.send(chat, { type: 'sticker', media: data, mimetype: 'image/webp' });
      return;
    default:
      await sock.message.send(chat, {
        type: 'document',
        media: data,
        mimetype,
        fileName: payload?.fileName || 'media',
      });
  }
}

export default {
  command: ['reveal'],
  aliases: ['rvo', 'resend'],
  description: 'Kirim ulang media yang di-reply (termasuk view-once)',
  usage: '{p}rvo\n\nReply pesan media (view once atau biasa), lalu ketik {p}rvo. Maksimal 15 detik menunggu HP pengirim.',
  category: 'owner',
  hidden: () => !rvoAvailable(),
  // No hiddenReply: hidden means the command stays completely silent.
  handler: async (message, { sock, isOwner }) => {
    if (!isOwner) return message.reply('Command ini khusus owner.');
    const quotedID = message.quoted?.key?.id;
    if (!quotedID) return message.reply('Reply pesan media (view once atau biasa) dulu, lalu ketik .rvo');

    // Candidates, best first: the quoted copy (often a stripped placeholder),
    // then the copy captured when the message first arrived.
    const candidates = [message.quoted?.message, lookupMedia(quotedID)].filter(Boolean);

    for (const candidate of candidates) {
      const inner = unwrap(candidate);
      if (!inner) continue;

      const audio = stickerAudio(inner);
      if (audio) {
        const data = await downloadWithRetry(sock, message, 'audioMessage', audio);
        if (data) {
          await sock.message.send(message.chat, { type: 'audio', media: data, mimetype: audio.mimetype || 'audio/ogg; codecs=opus' });
          logTag('RVO', `resent sound-sticker audio id=${quotedID}`);
          return undefined;
        }
      }

      const media = mediaPayload(inner);
      if (!media) continue;
      const data = await downloadWithRetry(sock, message, media.key, media.payload);
      if (!data) continue;
      await resend(sock, message.chat, media.key, media.payload, data);
      logTag('RVO', `resent ${media.key} id=${quotedID} chat=${message.chat}`);
      return undefined;
    }

    return message.reply(VIEW_ONCE_NOTICE);
  },
} satisfies Plugin;
