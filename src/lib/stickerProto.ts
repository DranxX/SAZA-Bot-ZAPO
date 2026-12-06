// By DranxX Creative
/**
 * Proto-level helpers for the sticker features zapo does not model:
 *
 * 1. Sound stickers. WhatsApp carries the audio in `StickerMessage.audioMessage`
 *    (field 26), which zapo's schema predates. zapo's codec writes `$unknowns`
 *    verbatim, so the field is encoded by hand and appended there — no schema
 *    patch, no fork.
 *
 * 2. Sticker annotations (a sticker used as a reaction). The association lives
 *    in the outer `messageContextInfo.messageAssociation` and the sticker
 *    itself in `associatedChildMessage` (field 91). Real annotations also carry
 *    a per-message 32-byte `messageSecret`; without it the server acks the send
 *    but WhatsApp clients do not stack the annotation, so one is generated per
 *    annotation here.
 *
 * 3. Lottie stickers. A Lottie (animated-vector) sticker keeps its media
 *    descriptor in `StickerMessage.contextInfo.mediaDomainInfo`; the reply
 *    fields around it must be stripped, not the whole contextInfo, or the
 *    sticker arrives as an unrenderable blob.
 */
import { randomBytes } from 'node:crypto';
import { proto } from 'zapo-js';

// MessageAssociation.AssociationType.STICKER_ANNOTATION
const STICKER_ANNOTATION = 11;
// Field 26, wire type 2: (26 << 3) | 2
const STICKER_AUDIO_TAG = [0xd2, 0x01];

function varint(value: number): number[] {
  const out: number[] = [];
  let n = value;
  while (n > 0x7f) {
    out.push((n & 0x7f) | 0x80);
    n >>>= 7;
  }
  out.push(n);
  return out;
}

/**
 * Encodes `StickerMessage.audioMessage` as a raw protobuf field so it can be
 * attached through `$unknowns`.
 */
export function encodeStickerAudioField(audioMessage: any): Uint8Array {
  const body = proto.Message.AudioMessage.encode(audioMessage).finish();
  const header = [...STICKER_AUDIO_TAG, ...varint(body.length)];
  const out = new Uint8Array(header.length + body.length);
  out.set(header, 0);
  out.set(body, header.length);
  return out;
}

/**
 * Reads `StickerMessage.audioMessage` back out of `$unknowns`. Needed by
 * `.tovid`: the descriptor survives decoding as raw bytes, so it must be
 * parsed before the audio can be downloaded.
 */
export function decodeStickerAudioField(raw: Uint8Array | undefined): any | null {
  if (!raw || raw.length < 3) return null;
  if (raw[0] !== STICKER_AUDIO_TAG[0] || raw[1] !== STICKER_AUDIO_TAG[1]) return null;
  let index = 2;
  let length = 0;
  let shift = 0;
  while (index < raw.length) {
    const byte = raw[index++];
    length |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) break;
    shift += 7;
  }
  const body = raw.subarray(index, index + length);
  try {
    return proto.Message.AudioMessage.decode(body);
  } catch {
    return null;
  }
}

/** Returns the audio descriptor carried by a sticker's `$unknowns`, if any. */
export function stickerAudioFromUnknowns(sticker: any): any | null {
  for (const raw of sticker?.$unknowns || []) {
    const audio = decodeStickerAudioField(raw);
    if (audio) return audio;
  }
  return null;
}

/**
 * Drops the reply context of a stored sticker while keeping the fields Lottie
 * and E2EE stickers need (`mediaDomainInfo`).
 */
export function sanitizeStickerContext(sticker: any): any {
  const contextInfo = sticker?.contextInfo;
  if (!contextInfo) return sticker;
  if (!contextInfo.mediaDomainInfo) return { ...sticker, contextInfo: null };
  return {
    ...sticker,
    contextInfo: {
      ...contextInfo,
      stanzaId: null,
      participant: null,
      quotedMessage: null,
      mentionedJid: null,
    },
  };
}

/**
 * Wraps a sticker message into a sticker-annotation reaction aimed at
 * `quoted` ({ id, fromMe, participant }).
 */
export function buildStickerAnnotation(
  stickerMessage: any,
  chat: string,
  quoted: { id: string; fromMe?: boolean; participant?: string },
): any {
  const parentMessageKey: any = {
    remoteJid: chat,
    fromMe: !!quoted?.fromMe,
    id: quoted?.id,
  };
  if (quoted?.participant) parentMessageKey.participant = quoted.participant;
  return {
    messageContextInfo: {
      messageSecret: new Uint8Array(randomBytes(32)),
      messageAssociation: {
        associationType: STICKER_ANNOTATION,
        parentMessageKey,
      },
    },
    associatedChildMessage: { message: { stickerMessage: sanitizeStickerContext(stickerMessage) } },
  };
}

/** True when the sticker is a Lottie (animated vector) sticker. */
export function isLottieSticker(sticker: any): boolean {
  return !!sticker?.isLottie;
}
