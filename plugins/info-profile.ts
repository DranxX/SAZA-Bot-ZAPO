// By DranxX Creative
import { getPremiumProfile } from '../src/lib/premiumStore.ts';
import { jidNumber, phoneJid, sameJid } from '../src/lib/sqlite.ts';
import type { Plugin } from '../src/lib/types.ts';

function getTarget(message: any, args: string[]): string | null {
  if (message.quoted?.sender) return message.quoted.sender;
  const mentioned = message.mentionedJid?.[0];
  if (mentioned) return mentioned;
  const raw = String(args?.[0] || '').replace(/[^0-9]/g, '');
  if (raw) return `${raw}@s.whatsapp.net`;
  return null;
}

function targetPhone(jid: string, groupMetadata: any): string {
  if (!jid) return '';
  if (jid.endsWith('@s.whatsapp.net')) return jidNumber(jid);
  if (jid.endsWith('@lid') && groupMetadata?.participants) {
    const p = groupMetadata.participants.find((item: any) => sameJid(item.id, jid) || sameJid(item.lid, jid));
    if (p?.phoneNumber) return jidNumber(p.phoneNumber);
  }
  return '';
}

function replyMention(sock: any, message: any, text: string, mentions: string[]) {
  return sock.message.send(message.chat, { type: 'text', text, }, { mentions, quote: message.event });
}

function mention(number: string) { return `@${number}`; }

export default {
  command: ['profile'],
  description: 'Lihat profil user',
  category: 'info',
  parallel: true,

  handler: async (message, { args, isOwner, sock, groupMetadata, sender, senderPhone }) => {
    const senderLid = sender?.endsWith('@lid') ? sender : null;
    const selfJid = senderPhone ? `${senderPhone}@s.whatsapp.net` : sender;
    const targetJid = isOwner ? (getTarget(message, args) || selfJid) : selfJid;
    const profile = getPremiumProfile(targetJid, isOwner ? null : senderLid, groupMetadata);
    const number = profile.number || targetPhone(targetJid, groupMetadata);
    const displayTarget = number ? mention(number) : profile.jid || targetJid || '-';
    const text = [
      `Profile ${displayTarget}`,
      '',
      `Premium: ${profile.isPremium ? 'Ya' : 'Tidak'}`,
      `Kredit: ${profile.credits}`,
    ].join('\n');

    if (number) return replyMention(sock, message, text, [phoneJid(number)]);
    return message.reply(text);
  },
} satisfies Plugin;
