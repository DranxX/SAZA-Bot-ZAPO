// By DranxX Creative
/**
 * Message wrapper — turns a raw zapo `message` event into the SAZA-style message
 * object (reply/react/delete helpers, extracted text, quoted, mentions).
 * The wrapped `event` is accepted verbatim by zapo as a send target (quote/revoke).
 */
import type { BotMessage } from './types.ts';

function getContentType(message: any): string {
  return Object.keys(message || {}).find((k) => message[k] != null) || '';
}

function unwrapMessage(message: any): any {
  let m = message;
  if (m?.ephemeralMessage) m = m.ephemeralMessage.message;
  if (m?.viewOnceMessageV2) m = m.viewOnceMessageV2.message;
  if (m?.documentWithCaptionMessage) m = m.documentWithCaptionMessage.message;
  if (m?.viewOnceMessageV2Extension) m = m.viewOnceMessageV2Extension.message;
  return m;
}

function extractText(message: any): string {
  const m = message;
  const body = m ? m[getContentType(m)] : null;
  return String(body?.caption || body?.text || body?.conversation || m?.conversation || '');
}

function cleanPhone(jid?: string | null): string {
  return String(jid || '').split(':')[0].split('@')[0];
}

/**
 * Resolves the sender identity of an incoming event: the normalized JID plus
 * the phone-number alias when the primary JID is a LID.
 *
 * Exported because the entrypoint needs the same identity as Messages() when it
 * keys per-sender flows (`.rstc --set` capture) before the handler runs.
 */
export function senderIdentity(event: any, ownJid: string): { sender: string; senderPhone: string } {
  const key = event?.key;
  if (!key?.remoteJid) return { sender: '', senderPhone: '' };
  const chat = String(key.remoteJid).split(':')[0];
  const isGroup = !!key.isGroup || chat.endsWith('@g.us');
  const fromMe = !!key.fromMe;

  let sender = isGroup
    ? (key.participantAlt || key.participant || (fromMe ? ownJid : chat))
    : (fromMe ? ownJid : chat);
  sender = String(sender || '').split(':')[0];

  // Prefer the phone-number alternate when the primary JID is a LID.
  const alt = key.participantAlt || key.remoteJidAlt || '';
  const senderPhone = sender.endsWith('@lid')
    ? (alt && !alt.endsWith('@lid') ? cleanPhone(alt) : '')
    : cleanPhone(sender);
  return { sender, senderPhone };
}

export function Messages(event: any, sock: any): BotMessage | null {
  const key = event?.key;
  if (!key?.remoteJid) return null;

  const ownJid: string = sock.getCredentials?.()?.meJid || '';
  const chat = String(key.remoteJid).split(':')[0];
  const isGroup = !!key.isGroup || chat.endsWith('@g.us');
  const fromMe = !!key.fromMe;

  // One identity resolver for the entrypoint and the handler, so per-sender
  // flows keyed before dispatch (like `.rstc --set`) match the handler's key.
  const { sender, senderPhone } = senderIdentity(event, ownJid);

  const raw = unwrapMessage(event.message);
  const mtype = raw ? getContentType(raw) : '';
  const text = extractText(raw);

  const ci = raw?.[mtype]?.contextInfo || raw?.extendedTextMessage?.contextInfo || {};
  const mentionedJid: string[] = ci?.mentionedJid || [];

  let quoted: any = null;
  try {
    if (ci?.stanzaId && ci?.quotedMessage) {
      const q = unwrapMessage(ci.quotedMessage);
      const qmtype = getContentType(q);
      const qSender = String(ci.participant || '').split(':')[0];
      quoted = {
        message: q, mtype: qmtype,
        text: extractText(q),
        participant: qSender,
        sender: qSender,
        key: { id: ci.stanzaId, fromMe: ownJid === qSender, remoteJid: chat, participant: qSender },
      };
    }
  } catch { quoted = null; }

  const msg: BotMessage = {
    key, id: key.id, chat, sender, senderPhone, isGroup, fromMe,
    pushName: event.pushName || '',
    text, mtype, message: raw, mentionedJid, quoted,
    contextInfo: ci, event,
    reply: (t) => sock.message.send(chat, String(t), { quote: event }),
    react: (emoji) => sock.message.send(chat, { type: 'reaction', emoji: String(emoji), target: event }),
    delete: () => sock.message.send(chat, { type: 'revoke', target: event }),
  };
  return msg;
}
