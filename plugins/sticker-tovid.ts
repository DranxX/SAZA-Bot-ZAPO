// By DranxX Creative
import type { Plugin } from '../src/lib/types.ts';
import { runToVid } from '../src/lib/stickerOps.ts';

export default {
  command: ['tovid'],
  description: 'Ubah sticker (termasuk sound sticker) atau video jadi MP4',
  category: 'sticker',
  parallel: true,
  handler: runToVid,
} satisfies Plugin;
