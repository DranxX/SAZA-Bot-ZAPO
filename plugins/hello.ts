// By DranxX Creative
/**
 * Sample TypeScript plugin — demonstrates the typed plugin surface.
 * .hello .hi
 */
import type { Plugin } from '../src/lib/types.ts';

function mention(number: string) { return `@${number}`; }
function phoneJid(number: string) { return `${number}@s.whatsapp.net`; }

export default {
  command: ['hello', 'hi'],
  description: 'Sapa bot (TypeScript plugin demo)',
  category: 'info',
  parallel: true,
  handler: async (message, { prefix, senderPhone, sender, sock }) => {
    const number = senderPhone;
    const displayTarget = number ? mention(number) : sender || '-';

    const text = `Halo ${displayTarget}! 👋\n\nIni plugin TypeScript di zapo.\nKetik ${prefix}menu untuk lihat command.`;

    if (number) {
      await sock.message.send(message.chat, { type: 'text', text, }, { mentions: [phoneJid(number)], quote: message.event });
    } else {
      await message.reply(text);
    }
  },
} satisfies Plugin;
