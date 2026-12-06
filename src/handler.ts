// By DranxX Creative
/**
 * Main handler — guards chain per incoming message:
 * before-hooks → ban check → status mode → prefix parse → plugin lookup →
 * premium tier → anti-spam (per contact) → command gate (free queue / premium
 * parallel) → plugin execution. Group metadata is cached via single-flight.
 */
import { getPlugin, getAllPlugins } from './lib/pluginLoader.ts';
import { isBanned, addTemporaryBan } from './lib/banStore.ts';
import { getPremiumProfile } from './lib/premiumStore.ts';
import { cached, invalidate } from './lib/singleflight.ts';
import { check as checkAntispam, sweep as antispamSweep } from './lib/antispam.ts';
import { logTag } from './lib/logger.ts';
import { run as gatedRun } from './lib/commandGate.ts';
import { isSelfGroup } from './lib/selfGroup.ts';
import { Messages } from './lib/messages.ts';
import config from './lib/config.ts';
import type { BotMessage, Ctx } from './lib/types.ts';

const ACTIVE_AI = new Map<string, number>();
const GROUP_METADATA_TTL_MS = 5 * 60 * 1000; // 5 min — zapo group cache has no update event documented

// Periodic cleanup of antispam tracking; unref so it never holds the process alive.
setInterval(() => antispamSweep(config.antispam?.windowMs), 5 * 60 * 1000).unref?.();

async function getGroupMetadata(sock: any, chatJid: string): Promise<any | null> {
  return cached('gm:' + chatJid, GROUP_METADATA_TTL_MS, async () => {
    try { return await sock.group.queryGroupMetadata(chatJid); }
    catch { return null; }
  }).catch(() => null);
}

function cleanPhone(jid?: string | null): string {
  return String(jid || '').replace(/@.*$/, '').replace(/:.*$/, '');
}

/**
 * Whether a group participant is the identity described by phone and/or lid.
 * Modern groups address members by LID, so matching only `participant.jid`
 * silently turned real admins into "not admin".
 */
function participantMatches(participant: any, phone: string, lid: string): boolean {
  const ids = [
    cleanPhone(participant?.jid),
    cleanPhone(participant?.phoneNumber),
    cleanPhone(participant?.lid),
  ].filter(Boolean);
  return ids.some((id) => (phone && id === phone) || (lid && id === lid));
}

/** Resolves the group admin flags for this sender / this bot session. */
function resolveAdminFlags(
  groupMetadata: any,
  senderPhone: string,
  senderLid: string,
  botNum: string,
  botLid: string,
): { isGroupAdmin: boolean; isBotGroupAdmin: boolean } {
  let isGroupAdmin = false;
  let isBotGroupAdmin = false;
  for (const participant of groupMetadata?.participants ?? []) {
    if (!participant?.isAdmin && !participant?.isSuperAdmin) continue;
    if (participantMatches(participant, senderPhone, senderLid)) isGroupAdmin = true;
    if (participantMatches(participant, botNum, botLid)) isBotGroupAdmin = true;
  }
  return { isGroupAdmin, isBotGroupAdmin };
}

export async function msgHandler(event: any, sock: any): Promise<void> {
  const _receivedAt = Date.now();
  try {
    const message: BotMessage | null = Messages(event, sock);
    if (!message?.sender) return;

    const text = message.text || '';
    const isGroup = message.isGroup;
    const sender = message.sender;
    const cleanSender = message.senderPhone || cleanPhone(sender);

    let groupMetadata: any = null;
    if (isGroup) groupMetadata = await getGroupMetadata(sock, message.chat);

    const ownerNum = cleanPhone(config.owner);
    const botNum = cleanPhone(config.bot);
    const isOwner = message.fromMe || cleanSender === ownerNum || cleanSender === botNum;

    const senderLid = sender.endsWith('@lid') ? cleanPhone(sender) : '';
    const botLid = cleanPhone(sock.getCredentials?.()?.meLid);
    const { isGroupAdmin, isBotGroupAdmin } = isGroup
      ? resolveAdminFlags(groupMetadata, cleanSender, senderLid, botNum, botLid)
      : { isGroupAdmin: false, isBotGroupAdmin: false };

    for (const p of getAllPlugins()) {
      if (p.before) try { await p.before(message, { sock, text, isGroup, isOwner, config, budy: text }); } catch {}
    }

    if (!text) return;

    const status = config.status || 'public';
    if (status === 'self' && cleanSender !== botNum && cleanSender !== ownerNum) return;
    if (status === 'ponly' && isGroup) return;
    if (status === 'gonly' && !isGroup) return;

    if (!isOwner) {
      const banSenderLid = sender.endsWith('@lid') ? sender : null;
      const banResult = isBanned(sender, banSenderLid, groupMetadata);
      if (banResult.banned) return;
    }

    // Per-group self mode: groups in the list only serve the owner (or the bot
    // itself). Dropped silently so the gate never leaks its own existence.
    if (isGroup && !isOwner && cleanSender !== botNum && isSelfGroup(message.chat)) return;

    const prefix = config.prefix || '.';
    let cmdName = '', args: string[] = [];
    if (text.startsWith(prefix)) {
      const parts = text.slice(prefix.length).trim().split(/\s+/);
      cmdName = (parts[0] || '').toLowerCase();
      args = parts.slice(1);
    } else if (text.startsWith('$ ') && isOwner) {
      cmdName = '$'; args = [text.slice(2).trim()];
    }
    if (!cmdName) return;

    const plugin = getPlugin(cmdName);
    if (!plugin) return;

    // A hidden command is unavailable in this session (for example .rvo on a
    // web-class pairing). It answers with the reason instead of silence.
    if (plugin.hidden?.()) {
      if (plugin.hiddenReply) return message.reply(plugin.hiddenReply);
      return;
    }

    // ── Tier resolve + anti-spam (per contact, sebelum mutation apa pun) ──
    let isPremium = false;
    if (!isOwner) {
      const pJid = cleanSender ? `${cleanSender}@s.whatsapp.net` : sender;
      const senderLid = sender.endsWith('@lid') ? sender : null;
      isPremium = !!getPremiumProfile(pJid, senderLid, groupMetadata).isPremium;

      const msgTsMs = event?.timestampSeconds ? Math.round(event.timestampSeconds * 1000) : 0;
      const spam = checkAntispam(cleanSender, { isOwner, isPremium }, config, msgTsMs);
      if (!spam.allowed) {
        if (spam.ban) {
          addTemporaryBan(sender, groupMetadata, Math.ceil((spam.banMs || 300000) / 1000), 'spam');
          return message.reply(`🚫 Kamu di-banned sementara (${Math.round((spam.banMs || 300000) / 60000)} menit) karena spam command.`);
        }
        if (spam.warn) return message.reply('⚠️ Jangan spam command. Beri jeda sebentar antar command ya.');
        return;
      }
    }

    const ukey = cleanPhone(sender);
    if (plugin.category === 'ai') {
      const act = ACTIVE_AI.get(ukey);
      if (act && Date.now() - act < 300000) return message.reply('⏳ AI sedang memproses. Tunggu selesai dulu ya.');
      ACTIVE_AI.set(ukey, Date.now());
    }

    const ctx: Ctx = {
      sock, message, prefix, args, q: args.join(' '), budy: text, commandName: cmdName,
      sender, isGroup, isOwner, ownerNum, botNum, groupMetadata, isGroupAdmin, isBotGroupAdmin,
      _receivedAt, senderPhone: cleanSender, pushname: message.pushName || '',
    };

    const chatType = isGroup ? 'group' : 'dm';
    logTag('cmd', `${cmdName} ${cleanSender} (${chatType})` + (args.length ? ' args: ' + args.join(' ') : ''));

    const tier: 'free' | 'premium' = (isOwner || isPremium) ? 'premium' : 'free';
    try {
      await gatedRun(cleanSender, tier, () => plugin.handler(message, ctx), config, { parallel: !!plugin.parallel });
    } catch (err: any) {
      if (err.code === 'EBUSY') await message.reply('⏳ Masih ada command yang diproses. Tunggu sebentar ya.').catch(() => {});
      else if (err.code === 'EQUEUEFULL') await message.reply('⏳ Antrean command penuh. Coba lagi sebentar lagi.').catch(() => {});
      else if (err.code === 'ETIMEDOUT') await message.reply('⏳ Command kamu kehabisan waktu menunggu antrean. Coba lagi ya.').catch(() => {});
      else {
        console.error(`[${cmdName}]`, err.message);
        await message.reply('Error: ' + err.message).catch(() => {});
      }
    } finally {
      if (plugin.category === 'ai') ACTIVE_AI.delete(ukey);
    }
  } catch (err: any) {
    console.error('[handler]', err.message);
  }
}
