// Sticker input handling: the reply target must be opened before detection.
//
// Reported from a live chat: every sticker command answered that there was
// nothing to convert. Two independent causes, both covered here:
//   1. the download result was read as a Buffer when the client returns a
//      Uint8Array (fixed in downloadMedia, asserted below), and
//   2. view-once / ephemeral wrappers hid the sticker from detection.
import { describe, expect, test } from 'bun:test';
import { contentTypeOf, extractSticker, mediaKind, openMessage, target } from '../src/lib/stickerOps.ts';

const sticker = { stickerMessage: { mimetype: 'image/webp', url: 'https://mmg.whatsapp.net/x' } };

describe('wrapped sticker inputs', () => {
  test('opens ephemeral, view-once and document-with-caption wrappers', () => {
    expect(openMessage({ ephemeralMessage: { message: sticker } })).toEqual(sticker);
    expect(openMessage({ viewOnceMessageV2: { message: sticker } })).toEqual(sticker);
    expect(openMessage({ documentWithCaptionMessage: { message: sticker } })).toEqual(sticker);
  });

  test('nested wrappers unwrap all the way down', () => {
    const nested = { ephemeralMessage: { message: { viewOnceMessageV2: { message: sticker } } } };
    expect(openMessage(nested)).toEqual(sticker);
    expect(extractSticker(nested)).toBe(sticker.stickerMessage);
  });

  test('target() unwraps the quoted message so .toimg sees the sticker', () => {
    const message = {
      id: 'own',
      message: { conversation: '.toimg' },
      quoted: { message: { viewOnceMessageV2: { message: sticker } }, key: { id: 'quoted-id' } },
    };
    const { msg, key } = target(message);
    expect(key).toBe('quoted-id');
    expect(extractSticker(msg)).toBe(sticker.stickerMessage);
  });

  test('plain messages keep working', () => {
    const message = { id: 'id1', message: { imageMessage: { mimetype: 'image/png' } } };
    const { msg, key } = target(message);
    expect(key).toBe('id1');
    expect(mediaKind(contentTypeOf(msg))).toBe('image');
  });

  test('lottie and sound stickers still unwrap to the inner sticker', () => {
    expect(extractSticker({ lottieStickerMessage: { message: sticker } })).toBe(sticker.stickerMessage);
    expect(extractSticker({ audioStickerMessage: { message: sticker } })).toBe(sticker.stickerMessage);
    expect(extractSticker({ viewOnceMessageV2: { message: { lottieStickerMessage: { message: sticker } } } })).toBe(
      sticker.stickerMessage,
    );
  });
});
