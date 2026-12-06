// By DranxX Creative
import type { Plugin } from '../src/lib/types.ts';
import { runToGif } from '../src/lib/stickerOps.ts';

export default {
  command: ['togif'],
  description: 'Ubah sticker animasi atau video jadi GIF',
  category: 'sticker',
  parallel: true,
  handler: runToGif,
} satisfies Plugin;
