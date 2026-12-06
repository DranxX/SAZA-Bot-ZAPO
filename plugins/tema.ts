// By DranxX Creative
/**
 * `.tema` (beta) — change a group's chat wallpaper and bubble colour scheme.
 *
 * Solid colours and bubble schemes send instantly; a custom wallpaper image is
 * encrypted and uploaded first (see lib/chatTheme.ts). Group-admin-only: the
 * server rejects the protocol message from a non-admin anyway.
 */
import type { Plugin } from '../src/lib/types.ts';
import { logTag } from '../src/lib/logger.ts';
import {
  THEME_PRESETS,
  THEME_SCHEMES,
  buildThemeMessage,
  buildThemeSetting,
  normalizeBubbleScheme,
  parseThemeInput,
  uploadWallpaper,
  type ThemePayload,
  type WallpaperRef,
} from '../src/lib/chatTheme.ts';

const HELP_ARGUMENTS = ['list', 'warna', 'daftar', 'help', '-h', '-help', '--help', '?'];

function usage(prefix: string): string {
  const colors = Object.keys(THEME_PRESETS).sort();
  const schemes = Object.keys(THEME_SCHEMES).sort();
  const schemeLines: string[] = [];
  for (let i = 0; i < schemes.length; i += 5) schemeLines.push(schemes.slice(i, i + 5).join(', '));

  return [
    '*Tema Grup* (beta)',
    '',
    `*Warna wallpaper*`,
    colors.map((name) => `${name}: #${THEME_PRESETS[name].toUpperCase()}`).join('\n'),
    '',
    '*Skema bubble*',
    schemeLines.join('\n'),
    '',
    '*Contoh*',
    `${prefix}tema pink`,
    `${prefix}tema #FF69B4`,
    `${prefix}tema bubble royal-blue-tonal`,
    `${prefix}tema pink | royal-blue-tonal`,
    `${prefix}tema reset`,
    `reply gambar + ${prefix}tema`,
    `${prefix}tema https://link-gambar.jpg`,
  ].join('\n');
}

function usageShort(prefix: string): string {
  return [
    '*Cara pakai*',
    `${prefix}tema <warna|#hex>`,
    `${prefix}tema bubble <skema>`,
    `${prefix}tema <warna> | <skema>`,
    `${prefix}tema reset`,
    `reply gambar + ${prefix}tema`,
    `${prefix}tema https://url-gambar`,
    `${prefix}tema list`,
  ].join('\n');
}

/** Blocks obvious SSRF targets; the fetch still resolves DNS normally. */
function assertPublicUrl(raw: string): void {
  const url = new URL(raw);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('hanya URL http/https');
  const host = url.hostname.toLowerCase();
  const blocked =
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host.endsWith('.localhost') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (blocked) throw new Error('URL internal tidak diizinkan');
}

async function fetchImage(url: string, maxBytes: number): Promise<Buffer> {
  assertPublicUrl(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status} saat mengambil gambar`);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) throw new Error(`gambar terlalu besar (batas ${maxBytes >> 20} MB)`);
    return buffer;
  } finally {
    clearTimeout(timer);
  }
}

/** Resolves the replied/attached image bytes. */
async function repliedImage(sock: any, message: any): Promise<Buffer | null> {
  const candidates = [message.quoted?.message, message.message];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const kind = Object.keys(candidate).find((k) => k.endsWith('Message') && k !== 'messageContextInfo');
    if (!kind?.startsWith('image')) continue;
    try {
      return Buffer.from(await sock.message.downloadBytes(candidate));
    } catch {
      continue;
    }
  }
  return null;
}

export default {
  command: ['tema'],
  aliases: ['settema', 'theme', 'temagc'],
  description: 'BETA — ubah wallpaper & skema bubble grup (admin grup)',
  usage: '{p}tema <warna|#hex>\n{p}tema bubble <skema>\n{p}tema reset\nreply gambar + {p}tema\n{p}tema list',
  category: 'group',
  parallel: true,
  handler: async (message, { sock, prefix, q, isGroup, isGroupAdmin, isOwner }) => {
    if (!isGroup) return message.reply('Perintah ini khusus grup.');
    if (!isGroupAdmin && !isOwner) return message.reply('Perintah ini khusus admin grup.');

    const raw = String(q || '').trim();
    if (HELP_ARGUMENTS.includes(raw.toLowerCase())) return message.reply(usage(prefix));

    let payload: ThemePayload | null = null;
    let image: Buffer | null = null;

    if (raw.toLowerCase().startsWith('bubble ')) {
      const scheme = normalizeBubbleScheme(raw.slice('bubble '.length));
      if (!scheme) return message.reply(`skema bubble tidak dikenali\n\n${usageShort(prefix)}`);
      payload = { clearTheme: false, hex: '', bubble: scheme, image: false };
    } else {
      payload = parseThemeInput(raw);
      if (payload?.image) {
        const url = raw.split(/\s+/).find((part) => /^https?:\/\//.test(part));
        if (!url) return message.reply(`reply gambar dulu, atau sertakan URL gambar\n\n${usageShort(prefix)}`);
        try {
          image = await fetchImage(url, 25 << 20);
        } catch (err: any) {
          return message.reply(err.message);
        }
      } else if (!payload) {
        image = await repliedImage(sock, message);
        if (!image) return message.reply(`input tema tidak dikenali\n\n${usageShort(prefix)}`);
        payload = { clearTheme: false, hex: '', bubble: '', image: true };
      }
    }

    await message.react('⏳').catch(() => {});
    let wallpaper: WallpaperRef | null = null;
    if (image) {
      try {
        wallpaper = await uploadWallpaper(sock, image);
      } catch (err: any) {
        await message.react('❌').catch(() => {});
        return message.reply('Gagal upload wallpaper: ' + err.message);
      }
    }

    const setting = buildThemeSetting(payload, wallpaper);
    try {
      await sock.message.send(message.chat, buildThemeMessage(setting));
    } catch (err: any) {
      await message.react('❌').catch(() => {});
      return message.reply('Gagal menerapkan tema: ' + err.message);
    }
    logTag('TEMA', `applied chat=${message.chat} hex=${payload.hex || '-'} bubble=${payload.bubble || '-'} image=${!!wallpaper}`);
    await message.react('✅').catch(() => {});
    return message.reply('✅ Tema grup diubah.');
  },
} satisfies Plugin;
