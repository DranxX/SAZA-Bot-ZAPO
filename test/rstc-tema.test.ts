// By DranxX Creative
/**
 * Unit tests for the ported command helpers: `.rstc` sticker selection and the
 * sticker-annotation envelope, `.tema` argument parsing, and the wallpaper
 * media envelope.
 */
import { describe, expect, test } from 'bun:test';
import { createDecipheriv, createHmac } from 'node:crypto';
import { buildStickerAnnotation, sanitizeStickerContext } from '../src/lib/stickerProto.ts';
import { pickStickers } from '../plugins/rstc.ts';
import {
  THEME_SCHEMES,
  buildThemeMessage,
  buildThemeSetting,
  encryptWallpaper,
  normalizeBubbleScheme,
  parseThemeInput,
} from '../src/lib/chatTheme.ts';

describe('rstc selector', () => {
  test('empty selector picks exactly one index', () => {
    const { indices, error } = pickStickers(5, '');
    expect(error).toBeUndefined();
    expect(indices).toHaveLength(1);
    expect(indices[0]).toBeGreaterThanOrEqual(0);
    expect(indices[0]).toBeLessThan(5);
  });

  test('all picks every slot in order', () => {
    expect(pickStickers(3, 'all').indices).toEqual([0, 1, 2]);
  });

  test('a number is one-based', () => {
    expect(pickStickers(4, '2').indices).toEqual([1]);
  });

  test('out of range and garbage input are rejected', () => {
    expect(pickStickers(4, '9').error).toContain('tidak ada');
    expect(pickStickers(4, 'abc').error).toContain('Pilih nomor');
    expect(pickStickers(0, '').error).toContain('Belum ada');
  });
});

describe('sticker annotation', () => {
  test('carries the association, a message secret and the sticker child', () => {
    const payload = buildStickerAnnotation(
      { url: 'https://example.test/s.webp', mediaKey: new Uint8Array(32) },
      '120363000000000000@g.us',
      { id: 'PARENT-1', fromMe: false, participant: '628111@s.whatsapp.net' },
    );
    expect(payload.messageContextInfo.messageAssociation.associationType).toBe(11);
    expect(payload.messageContextInfo.messageAssociation.parentMessageKey.id).toBe('PARENT-1');
    expect(payload.messageContextInfo.messageAssociation.parentMessageKey.remoteJid).toBe(
      '120363000000000000@g.us',
    );
    expect(payload.messageContextInfo.messageSecret.length).toBe(32);
    expect(payload.associatedChildMessage.message.stickerMessage.url).toBe(
      'https://example.test/s.webp',
    );
  });

  test('Lottie mediaDomainInfo survives, reply fields are stripped', () => {
    const sticker = {
      isLottie: true,
      contextInfo: {
        stanzaId: 'OLD-REPLY',
        participant: '628222@s.whatsapp.net',
        mediaDomainInfo: { domain: 'mmg.whatsapp.net' },
      },
    };
    const sanitized = sanitizeStickerContext(sticker);
    expect(sanitized.contextInfo.mediaDomainInfo.domain).toBe('mmg.whatsapp.net');
    expect(sanitized.contextInfo.stanzaId).toBeNull();
    expect(sanitized.contextInfo.participant).toBeNull();
  });

  test('a plain sticker loses its whole reply context', () => {
    expect(sanitizeStickerContext({ contextInfo: { stanzaId: 'X' } }).contextInfo).toBeNull();
  });
});

describe('tema arguments', () => {
  test('preset, hex, clear and bubble forms', () => {
    expect(parseThemeInput('pink')?.hex).toBe('ff69b4');
    expect(parseThemeInput('#FF69B4')?.hex).toBe('ff69b4');
    expect(parseThemeInput('reset')?.clearTheme).toBe(true);
    expect(parseThemeInput('bubble royal-blue-tonal')?.bubble).toBe(THEME_SCHEMES['royal-blue-tonal']);
  });

  test('colour plus scheme in one argument', () => {
    const payload = parseThemeInput('pink | royal-blue-tonal');
    expect(payload?.hex).toBe('ff69b4');
    expect(payload?.bubble).toBe('Royal-Blue@Tonal');
  });

  test('unknown input is rejected instead of sending a fake theme', () => {
    expect(parseThemeInput('ngawur')).toBeNull();
    expect(normalizeBubbleScheme('tidak-ada')).toBe('');
  });

  test('a solid colour becomes an ARGB wallpaper in a protocol message', () => {
    const setting = buildThemeSetting(
      { clearTheme: false, hex: 'ff69b4', bubble: 'Royal-Blue@Tonal', image: false },
      null,
    );
    expect(setting.solidColor.backgroundLightArgb).toBe(0xffff69b4 >>> 0);
    expect(setting.colorSchemeId).toBe('Royal-Blue@Tonal');
    const message = buildThemeMessage(setting);
    expect(message.protocolMessage.type).toBe(34);
    expect(message.protocolMessage.chatThemeSetting.solidColor).toBeDefined();
  });
});

describe('wallpaper envelope', () => {
  test('encrypts with the WhatsApp media envelope (verifiable MAC tail)', () => {
    const data = Buffer.from('wallpaper-bytes');
    const out = encryptWallpaper(data);
    expect(out.mediaKey.length).toBe(32);
    expect(out.body.length).toBe(Math.ceil(data.length / 16) * 16 + 10);
    expect(out.fileSha256.length).toBe(32);

    // Recompute the MAC with the derived key: the recipe is fixed by WhatsApp.
    const expanded = hkdf(out.mediaKey, Buffer.alloc(32), Buffer.from('WhatsApp Chat Wallpaper Keys'), 112);
    const iv = expanded.subarray(0, 16);
    const cipherKey = expanded.subarray(16, 48);
    const macKey = expanded.subarray(48, 80);
    const encrypted = out.body.subarray(0, out.body.length - 10);
    const mac = createHmac('sha256', macKey).update(iv).update(encrypted).digest().subarray(0, 10);
    expect(Buffer.compare(mac, out.body.subarray(out.body.length - 10))).toBe(0);

    const decipher = createDecipheriv('aes-256-cbc', cipherKey, iv);
    const plain = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    expect(plain.subarray(0, data.length).toString()).toBe('wallpaper-bytes');
  });
});

/** HKDF-SHA256, mirrored here so the test does not reuse the implementation. */
function hkdf(secret: Buffer, salt: Buffer, info: Buffer, length: number): Buffer {
  const prk = createHmac('sha256', salt).update(secret).digest();
  const blocks: Buffer[] = [];
  let previous = Buffer.alloc(0);
  let filled = 0;
  for (let i = 1; filled < length; i++) {
    const block = createHmac('sha256', prk)
      .update(Buffer.concat([previous, info, Buffer.from([i])]))
      .digest();
    blocks.push(block);
    previous = block;
    filled += block.length;
  }
  return Buffer.concat(blocks).subarray(0, length);
}

describe('rstc set capture key', () => {
  test('entrypoint and command arm the same sender key', async () => {
    const { senderIdentity } = await import('../src/lib/messages.ts');
    const { armPending, takePending } = await import('../src/lib/pending.ts');

    // An owner sticker arriving in a LID-addressed DM: the plugin must arm the
    // same key the entrypoint later passes to handleOwnerSticker.
    const event = {
      key: { remoteJid: '111222333@lid', fromMe: false, id: 'X' },
      message: { stickerMessage: { url: 'https://example.test/s.webp' } },
    };
    const { sender, senderPhone } = senderIdentity(event, '');
    const captureKey = senderPhone || String(sender || '').split('@')[0];
    armPending(captureKey, 'rstc-set', 'new', 60000);
    expect(takePending(captureKey, 'rstc-set')?.data).toBe('new');
  });

  test('a phone-number JID resolves to digits', async () => {
    const { senderIdentity } = await import('../src/lib/messages.ts');
    const event = {
      key: { remoteJid: '628111@s.whatsapp.net', fromMe: false, id: 'Y' },
      message: { stickerMessage: {} },
    };
    expect(senderIdentity(event, '').senderPhone).toBe('628111');
  });
});
