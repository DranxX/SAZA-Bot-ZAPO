// By DranxX Creative
import type { Plugin } from '../src/lib/types.ts';
import { runSticker } from '../src/lib/stickerOps.ts';

export default {
  command: ['s'],
  description: 'Ubah gambar/video/GIF jadi sticker (video bersuara jadi sound sticker)',
  category: 'sticker',
  parallel: true,
  handler: runSticker,
} satisfies Plugin;
