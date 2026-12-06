// By DranxX Creative
/**
 * Shared implementation for the sticker commands. The plugin loader registers
 * exactly one plugin per file, so each command lives in its own thin plugin and
 * delegates here.
 *
 * Sound-sticker audio rides in `StickerMessage.audioMessage` (field 26), which
 * WhatsApp strips from quoted copies. `.tovid` therefore recovers the original
 * descriptor from the media cache by quoted message ID.
 */
import { unwrapMessage } from 'zapo-js';
import * as media from './mediaTools.ts';
import { lookup } from './mediaCache.ts';
import { encodeStickerAudioField, stickerAudioFromUnknowns } from './stickerProto.ts';

/**
 * Opens ephemeral / view-once / document-with-caption wrappers.
 *
 * Wrappers sit between the reply and the media, so without this every detection
 * below reads `viewOnceMessageV2` instead of `stickerMessage` and the command
 * claims there is nothing to convert. Downloads were already safe — zapo-js
 * unwraps inside resolveMediaPayload — only the detection was blind. Uses the
 * library's own unwrapper so the wrapper list never drifts from the protocol.
 */
export function openMessage(msg: any): any | null {
  return msg ? (unwrapMessage(msg) ?? null) : null;
}

/** Pulls a StickerMessage out of a plain, Lottie or audio-sticker wrapper. */
export function extractSticker(msg: any): any | null {
  msg = openMessage(msg);
  if (!msg) return null;
  if (msg.stickerMessage) return msg.stickerMessage;
  // Lottie (animated vector) stickers arrive wrapped; without this unwrap they
  // look like "bukan sticker" to every conversion command.
  if (msg.lottieStickerMessage?.message?.stickerMessage) {
    return msg.lottieStickerMessage.message.stickerMessage;
  }
  if (msg.audioStickerMessage?.message?.stickerMessage) {
    return msg.audioStickerMessage.message.stickerMessage;
  }
  return null;
}

/** Content-type key of a proto message, ignoring bookkeeping fields. */
export function contentTypeOf(msg: any): string {
  if (!msg) return '';
  return (
    Object.keys(msg).find(
      (k) => (k === 'conversation' || k.includes('Message')) && k !== 'senderKeyDistributionMessage' && k !== 'messageContextInfo',
    ) || ''
  );
}

/** Strips the trailing "Message" from a content-type key. */
export function mediaKind(mtype: string): string {
  return String(mtype || '').replace(/Message$/, '');
}

/** Resolves the acted-on message: the reply target when present, else this one. */
export function target(message: any): { msg: any; key: string } {
  if (message.quoted?.message) {
    return { msg: openMessage(message.quoted.message), key: message.quoted.key?.id };
  }
  return { msg: openMessage(message.message), key: message.id };
}

/** Downloads the bytes carried by an unwrapped proto message. */
export async function downloadMedia(sock: any, msg: any): Promise<Buffer> {
  const bytes = await sock.message.downloadBytes(msg);
  return Buffer.from(bytes);
}

/** Mimetype of the media descriptor carried by `msg`. */
export function mediaMimetype(msg: any): string {
  const kind = mediaKind(contentTypeOf(msg));
  return msg?.[`${kind}Message`]?.mimetype || '';
}

/** Uploads both halves and sends a sound sticker (unquoted, by design). */
export async function sendSoundSticker(
  sock: any,
  chat: string,
  sticker: Buffer,
  audio: Buffer,
  seconds: number,
): Promise<void> {
  const [stickerUp, audioUp, waveform] = await Promise.all([
    sock.message.upload(sticker, { type: 'sticker', mimetype: 'image/webp' }),
    sock.message.upload(audio, { type: 'audio', mimetype: 'audio/ogg; codecs=opus' }),
    media.audioWaveform(audio).catch(() => null),
  ]);

  const audioMessage: any = {
    url: audioUp.url,
    directPath: audioUp.directPath,
    mediaKey: audioUp.mediaKey,
    fileSha256: audioUp.fileSha256,
    fileEncSha256: audioUp.fileEncSha256,
    fileLength: audioUp.fileLength,
    mediaKeyTimestamp: audioUp.mediaKeyTimestamp,
    mimetype: 'audio/ogg; codecs=opus',
    // Working senders use a plain audio attachment (ptt false); a voice-note
    // shaped one is what receivers refuse to play.
    ptt: false,
    seconds,
    ...(waveform ? { waveform } : {}),
  };

  const stickerMessage: any = {
    url: stickerUp.url,
    directPath: stickerUp.directPath,
    mediaKey: stickerUp.mediaKey,
    fileSha256: stickerUp.fileSha256,
    fileEncSha256: stickerUp.fileEncSha256,
    fileLength: stickerUp.fileLength,
    mediaKeyTimestamp: stickerUp.mediaKeyTimestamp,
    mimetype: 'image/webp',
    width: 512,
    height: 512,
    isAnimated: true,
    isAvatar: false,
    isAiSticker: false,
    isLottie: false,
    // Official sound stickers announce the sound with this emoji.
    emojis: '🔊',
    premium: 0,
    stickerSentTs: Math.floor(Date.now() / 1000),
    // zapo's codec appends $unknowns verbatim — that is where field 26 lives.
    $unknowns: [encodeStickerAudioField(audioMessage)],
  };

  // No quote context on purpose: WhatsApp strips the audio attachment from a
  // quoted sound sticker, so the recipient would receive a silent sticker.
  //
  // Shape: phones wrap a sound sticker in `audioStickerMessage` (Message field
  // 134). A bare `stickerMessage` arrives silent even with a perfect audio
  // descriptor inside it.
  await sock.message.send(chat, { audioStickerMessage: { message: { stickerMessage } } });
}

/** `.s` — image/GIF/video to sticker, or to sound sticker when it has audio. */
export async function runSticker(message: any, { sock, args }: any): Promise<any> {
  const { msg } = target(message);
  const kind = mediaKind(contentTypeOf(msg));
  if (!msg || (kind !== 'image' && kind !== 'video')) {
    return message.reply('Reply gambar/video/GIF, atau kirim media dengan caption .s');
  }

  const data = await downloadMedia(sock, msg);
  if (!data?.length) return message.reply('Download media kosong — coba kirim ulang.');
  const mimetype = mediaMimetype(msg);
  const noAudio = (args || []).includes('--no-audio');

  try {
    const hasAudio = kind === 'video' && !noAudio && (await media.hasAudioTrack(data));
    if (hasAudio) {
      const duration = (await media.videoDuration(data)) || 6;
      const { sticker, audio, seconds } = await media.soundSticker(data, duration);
      await sendSoundSticker(sock, message.chat, sticker, audio, seconds);
      return;
    }
    const animated = kind === 'video' || mimetype === 'image/gif';
    const sticker = await media.toSticker(data, { animated });
    await sock.message.send(
      message.chat,
      { type: 'sticker', media: sticker, mimetype: 'image/webp' },
      { quote: message.event },
    );
  } catch (err: any) {
    return message.reply(`Gagal bikin sticker: ${err.message}`);
  }
}

/** `.toimg` — sticker to PNG. */
export async function runToImg(message: any, { sock }: any): Promise<any> {
  const { msg } = target(message);
  const sticker = extractSticker(msg);
  if (!sticker) return message.reply('Reply sticker yang mau diubah jadi gambar.');
  try {
    const data = await downloadMedia(sock, { stickerMessage: sticker });
    if (!media.isWebp(data)) return message.reply('Data sticker bukan WebP yang valid.');
    const png = await media.toPng(data);
    await sock.message.send(
      message.chat,
      { type: 'image', media: png, mimetype: 'image/png' },
      { quote: message.event },
    );
  } catch (err: any) {
    return message.reply(`Gagal konversi: ${err.message}`);
  }
}

/** `.togif` — animated sticker or video to a looping MP4 GIF. */
export async function runToGif(message: any, { sock }: any): Promise<any> {
  const { msg } = target(message);
  const sticker = extractSticker(msg);
  try {
    let mp4: Buffer;
    if (sticker) {
      const data = await downloadMedia(sock, { stickerMessage: sticker });
      if (!media.isAnimatedWebp(data)) {
        return message.reply('Sticker statis tidak punya gerakan — pakai .toimg.');
      }
      mp4 = await media.toMp4(data);
    } else {
      const kind = mediaKind(contentTypeOf(msg));
      if (kind !== 'video') return message.reply('Media ini tidak punya gerakan — pakai .toimg.');
      const data = await downloadMedia(sock, msg);
      mp4 = await media.videoToMp4(data, { keepAudio: false });
    }
    await sock.message.send(
      message.chat,
      { type: 'video', media: mp4, mimetype: 'video/mp4', gifPlayback: true },
      { quote: message.event },
    );
  } catch (err: any) {
    return message.reply(`Gagal konversi: ${err.message}`);
  }
}

/** `.tovid` — sticker (sound sticker keeps its audio) or video to MP4. */
export async function runToVid(message: any, { sock }: any): Promise<any> {
  const quotedId = message.quoted?.key?.id;
  // Prefer the arrival snapshot: the quoted copy has the audio stripped.
  const sticker = extractSticker(lookup(quotedId)) || extractSticker(target(message).msg);
  try {
    if (!sticker) {
      const { msg } = target(message);
      const kind = mediaKind(contentTypeOf(msg));
      if (kind !== 'video') return message.reply('Media ini tidak punya gerakan — pakai .toimg.');
      const data = await downloadMedia(sock, msg);
      const mp4 = await media.videoToMp4(data, { keepAudio: true });
      await sock.message.send(
        message.chat,
        { type: 'video', media: mp4, mimetype: 'video/mp4' },
        { quote: message.event },
      );
      return;
    }
    const stickerBytes = await downloadMedia(sock, { stickerMessage: sticker });
    if (!media.isAnimatedWebp(stickerBytes)) {
      return message.reply('Sticker statis tidak punya gerakan — pakai .toimg.');
    }
    let audio: Buffer | null = null;
    const audioDescriptor = stickerAudioFromUnknowns(sticker);
    if (audioDescriptor) {
      audio = await downloadMedia(sock, { audioMessage: audioDescriptor });
    }
    const mp4 = await media.toMp4(stickerBytes, audio);
    await sock.message.send(
      message.chat,
      { type: 'video', media: mp4, mimetype: 'video/mp4', jpegThumbnail: await media.thumbnail(mp4) },
      { quote: message.event },
    );
  } catch (err: any) {
    return message.reply(`Gagal konversi: ${err.message}`);
  }
}
