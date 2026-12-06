// By DranxX Creative
import { addPremiumUser, deletePremiumUser, listPremiumUsers } from '../src/lib/premiumStore.ts';
import { jidNumber, phoneJid, sameJid } from '../src/lib/sqlite.ts';
import type { Plugin } from '../src/lib/types.ts';

// ── Helpers ───────────────────────────────────────────────────────────────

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
  if (jid.endsWith('@s.whatsapp.net')) return jidNumber(jid);
  if (jid.endsWith('@lid') && groupMetadata?.participants) {
    const participant = groupMetadata.participants.find((item: any) => sameJid(item.id, jid) || sameJid(item.lid, jid));
    if (participant?.phoneNumber) return jidNumber(participant.phoneNumber);
  }
  return '';
}

function replyMention(sock: any, message: any, text: string, mentions: string[]) {
  return sock.message.send(message.chat, { type: 'text', text, }, { mentions, quote: message.event });
}

function mention(number: string) { return `@${number}`; }

function parseDuration(str: string | null): number {
  if (!str) return 0;
  let total = 0;
  for (const match of str.matchAll(/(\d+)\s*(s|m|h|d)/gi)) {
    const value = parseInt(match[1], 10);
    switch (match[2].toLowerCase()) {
      case 's': total += value; break;
      case 'm': total += value * 60; break;
      case 'h': total += value * 3600; break;
      case 'd': total += value * 86400; break;
    }
  }
  return total;
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return 'Permanent';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts: string[] = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (s) parts.push(`${s}s`);
  return parts.join(' ') || '0s';
}

function getDurationArg(args: string[]): string | null {
  for (const arg of args) {
    if (/\d+\s*(s|m|h|d)/i.test(arg)) return arg;
  }
  return null;
}

// ── Plugin ────────────────────────────────────────────────────────────────

export default {
  command: ['addprem', 'delprem', 'listprem'],
  description: 'Kelola premium user',
  category: 'owner',

  handler: async (message, { commandName, args, isOwner, sock, groupMetadata }) => {
    if (!isOwner) return;

    if (commandName === 'listprem') {
      const list = listPremiumUsers();
      if (!list.length) return message.reply('Tidak ada user premium.');

      const mentions: string[] = [];
      const now = Date.now();
      const text = list.map((entry: any, index: number) => {
        const number = entry.number || '';
        if (number) mentions.push(phoneJid(number));
        const remaining = entry.expiry ? formatDuration(Math.ceil((entry.expiry - now) / 1000)) : 'Permanent';
        return `${index + 1}. ${number ? mention(number) : entry.jid}\n   Sisa: ${remaining}\n   Kredit: ${entry.credits}`;
      }).join('\n\n');

      return replyMention(sock, message, `*Premium Users:*\n\n${text}`, mentions);
    }

    const target = getTarget(message, args);
    if (!target.jid) return message.reply('Target wajib reply/tag/nomor.');

    const number = targetPhone(target.jid, groupMetadata);
    const mentions = number ? [phoneJid(number)] : [];

    if (commandName === 'addprem') {
      const durationSec = parseDuration(getDurationArg(args));
      const result = addPremiumUser(target.jid, groupMetadata, durationSec);
      if (!result.ok) return message.reply(result.error);
      const displayNumber = result.entry.number || number;
      const durText = durationSec > 0 ? formatDuration(durationSec) : 'permanent';
      const action = result.created ? 'added to premium' : 'premium duration updated';
      return replyMention(
        sock, message,
        `${displayNumber ? mention(displayNumber) : 'User'} ${action} (${durText}).\nCredits: ${result.entry.credits}.`,
        mentions,
      );
    }

    if (commandName === 'delprem') {
      const result = deletePremiumUser(target.jid, groupMetadata);
      const displayNumber = ('entry' in result ? result.entry?.number : undefined) || number;
      if (!result.ok) {
        return replyMention(sock, message, `${displayNumber ? mention(displayNumber) : 'User'} ${result.error}`, mentions);
      }
      return replyMention(sock, message, `${displayNumber ? mention(displayNumber) : 'User'} removed from premium.`, mentions);
    }
  },
} satisfies Plugin;
