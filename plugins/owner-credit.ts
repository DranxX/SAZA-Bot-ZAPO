// By DranxX Creative
import { setPremiumCredits, addPremiumCredits, removePremiumCredits } from '../src/lib/premiumStore.ts';
import type { Plugin } from '../src/lib/types.ts';

// ── Helpers (sama pola dengan owner-premium) ──────────────────────────────

function getTarget(message: any, args: string[]) {
  if (message.quoted?.sender) return { jid: message.quoted.sender, consumedArgs: 0 };

  const mentioned = message.mentionedJid?.[0];
  if (mentioned) return { jid: mentioned, consumedArgs: 0 };

  let hasNumberArg = false;
  for (const arg of args || []) {
    const stripped = arg.replace(/\D/g, '');
    if (stripped.length >= 7) { hasNumberArg = true; break; }
  }

  if (!hasNumberArg && message.chat && !message.chat.endsWith('@g.us')) {
    return { jid: message.chat, consumedArgs: 0 };
  }

  const raw = String(args?.[0] || '').replace(/[^0-9]/g, '');
  if (raw) return { jid: `${raw}@s.whatsapp.net`, consumedArgs: 1 };

  return { jid: null, consumedArgs: 0 };
}

function targetPhone(jid: string, groupMetadata: any): string {
  if (!jid) return '';
  if (jid.endsWith('@s.whatsapp.net')) return jid.split(':')[0].split('@')[0];
  return '';
}

function replyMention(sock: any, message: any, text: string, mentions: string[]) {
  return sock.sendMessage(message.chat, { text, mentions }, { quoted: message });
}

function mention(number: string): string {
  return `@${number}`;
}

function phoneJid(number: string): string {
  return `${number}@s.whatsapp.net`;
}

// ── Plugin ────────────────────────────────────────────────────────────────

export default {
  command: ['addcredit', 'decredit', 'setcredit'],
  description: 'Kelola credit premium (tambah/kurangi/atur)',
  category: 'owner',
  handler: async (message: any, { commandName, args, isOwner, sock, groupMetadata }: any) => {
    if (!isOwner) return;

    const target = getTarget(message, args);
    if (!target.jid) return message.reply('Target wajib reply/tag/nomor.');

    const amount = parseInt((args || []).find((a: string) => /^\d+$/.test(a)), 10);
    if (!amount || amount < 0) {
      return message.reply(`Jumlah credit wajib berupa angka, contoh: .${commandName} @user 10`);
    }

    const number = targetPhone(target.jid, groupMetadata);
    const mentions = number ? [phoneJid(number)] : [];
    const display = number ? mention(number) : 'User';

    let result: any;
    let verb: string;
    if (commandName === 'addcredit') {
      result = addPremiumCredits(target.jid, null, groupMetadata, amount);
      verb = `+${amount} credit`;
    } else if (commandName === 'decredit') {
      result = removePremiumCredits(target.jid, null, groupMetadata, amount);
      verb = `-${amount} credit`;
    } else {
      result = setPremiumCredits(target.jid, null, groupMetadata, amount);
      verb = `credit diatur ke ${amount}`;
    }

    if (!result.ok) return message.reply(`${display} ${result.error}`);
    return replyMention(sock, message, `${display} ${verb}.\nCredits: ${result.entry.credits}.`, mentions);
  }
} as Plugin;
