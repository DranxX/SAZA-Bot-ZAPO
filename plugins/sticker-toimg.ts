// By DranxX Creative
import type { Plugin } from '../src/lib/types.ts';
import { runToImg } from '../src/lib/stickerOps.ts';

export default {
  command: ['toimg', 'toimage'],
  description: 'Ubah sticker jadi gambar PNG',
  category: 'sticker',
  parallel: true,
  handler: runToImg,
} satisfies Plugin;
