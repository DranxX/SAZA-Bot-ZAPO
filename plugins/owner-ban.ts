// By DranxX Creative
import { addBan, removeBan, listBans } from '../src/lib/banStore.ts';
import { jidNumber, phoneJid, sameJid } from '../src/lib/sqlite.ts';
import type { Plugin } from '../src/lib/types.ts';

function parseDuration(str: string | null): number {
  if (!str) return 0;
  let total = 0;
  for (const m of str.matchAll(/(\d+)\s*(s|m|h|d)/gi)) {
    const val = parseInt(m[1]);
    switch (m[2].toLowerCase()) {
      case 's': total += val; break;
      case 'm': total += val * 60; break;
      case 'h': total += val * 3600; break;
      case 'd': total += val * 86400; break;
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

function getTarget(message: any, args: string[]): string | null {
  if (message.quoted) return message.quoted.sender;
  const mentioned = message.mentionedJid?.[0];
  if (mentioned) return mentioned;
  let hasNumberArg = false;
  for (const arg of args) {
    const stripped = arg.replace(/\D/g, '');
    if (stripped.length >= 7) { hasNumberArg = true; break; }
  }
  if (!hasNumberArg && message.chat && !message.chat.endsWith('@g.us')) {
    return message.chat;
  }
  const num = args[0]?.replace(/[^0-9]/g, '');
  if (num) return num + '@s.whatsapp.net';
  return null;
}

function getDurationArg(args: string[]): string | null {
  for (const arg of args) {
    if (/\d+\s*(s|m|h|d)/i.test(arg)) return arg;
  }
  return null;
}

function resolvePhone(jid: string, groupMetadata: any): string | null {
  if (!jid) return null;
  if (jid.endsWith('@s.whatsapp.net')) return jidNumber(jid);
  if (jid.endsWith('@lid') && groupMetadata?.participants) {
    const p = groupMetadata.participants.find((p: any) => sameJid(p.id, jid) || sameJid(p.lid, jid));
    if (p?.phoneNumber) return jidNumber(p.phoneNumber);
    return null;
  }
  return jidNumber(jid);
}

function replyMention(sock: any, message: any, text: string, jids: string[]) {
  return sock.message.send(message.chat, { type: 'text', text, }, { mentions: jids, quote: message.event });
}

function mentionTag(phoneNum: string) { return `@${phoneNum}`; }

export default {
  command: ['ban', 'unban', 'listban', 'banlist'],
  description: 'Ban/unban user dari bot',
  category: 'owner',

  handler: async (message, { commandName, args, isOwner, ownerNum, botNum, groupMetadata, sock }) => {
    if (!isOwner) return;

    if (commandName === 'listban' || commandName === 'banlist') {
      const list = listBans();
      if (!list.length) return message.reply('Tidak ada user yang di-ban.');

      const now = Date.now();
      const mentions: string[] = [];
      const text = list.map((e: any, i: number) => {
        const num = e.number || e.jid.split('@')[0];
        const jid = phoneJid(num);
        mentions.push(jid);
        const remaining = e.expiry ? formatDuration(Math.ceil((e.expiry - now) / 1000)) : 'Permanent';
        return `${i + 1}. ${mentionTag(num)}\n   Sisa: ${remaining}`;
      }).join('\n\n');

      await replyMention(sock, message, `*Banned Users:*\n\n${text}`, mentions);
      return;
    }

    let target = getTarget(message, args);
    if (!target) return message.reply('Tag/reply/ketik nomor user!');

    let phone = resolvePhone(target, groupMetadata);
    const isLid = target.endsWith('@lid');

    if (isLid && !phone && !groupMetadata) {
      return message.reply('Gak bisa resolve LID di group. Gunakan nomor atau @mention.');
    }
    if (isLid && !phone) {
      return message.reply('Gak bisa resolve nomor dari LID ini.');
    }

    const displayNum = phone || target.split(':')[0].split('@')[0];
    const targetNum = displayNum.replace(/\D/g, '');

    if (targetNum === String(ownerNum || '').replace(/\D/g, '') ||
      targetNum === String(botNum || '').replace(/\D/g, '')) {
      return message.reply('Gak bisa ban owner/bot!');
    }

    const targetJid = phoneJid(displayNum);

    if (commandName === 'ban') {
      const durationSec = parseDuration(getDurationArg(args));
      addBan(target, groupMetadata, durationSec);
      const durText = durationSec > 0 ? formatDuration(durationSec) : 'permanent';
      await replyMention(sock, message, `${mentionTag(displayNum)} has been banned (${durText}).`, [targetJid]);
    } else if (commandName === 'unban') {
      const result = removeBan(target, groupMetadata);
      if (!result.ok) {
        return replyMention(sock, message, `${mentionTag(displayNum)} ${result.error}`, [targetJid]);
      }
      await replyMention(sock, message, `${mentionTag(displayNum)} has been unbanned.`, [targetJid]);
    }
  },
} satisfies Plugin;
