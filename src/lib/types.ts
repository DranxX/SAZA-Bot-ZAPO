// By DranxX Creative
/**
 * Shared types for plugins and the handler.
 * Zapo types (WaIncomingMessageEvent etc.) come from 'zapo-js'; the wrapper in
 * lib/messages.ts adds the SAZA-style helpers on top of the raw event.
 */
import type { AppConfig } from './config.ts';

export interface BotMessage {
  key: any;            // zapo WaMessageKey (remoteJid, id, fromMe, participant, ...)
  id: string;
  chat: string;        // normalized chat JID
  sender: string;      // sender JID (participant in groups, remoteJid in DMs)
  senderPhone: string; // digits-only phone, resolved from alt/phone JID when possible
  isGroup: boolean;
  fromMe: boolean;
  pushName: string;
  text: string;
  mtype: string;
  message: any;        // raw Proto.IMessage
  mentionedJid: string[];
  quoted: any | null;
  contextInfo: any;
  event: any;          // original WaIncomingMessageEvent — accepted verbatim as send target
  reply: (text: string) => Promise<any>;
  react: (emoji: string) => Promise<any>;
  delete: () => Promise<any>;
}

export interface Ctx {
  sock: any;              // zapo WaClient
  message: BotMessage;
  prefix: string;
  args: string[];
  q: string;
  budy: string;
  commandName: string;
  sender: string;
  senderPhone: string;
  isGroup: boolean;
  isOwner: boolean;
  ownerNum: string;
  botNum: string;
  groupMetadata: any;
  isGroupAdmin: boolean;
  isBotGroupAdmin: boolean;
  pushname: string;
  _receivedAt: number;
}

export interface Plugin {
  command: string | string[];
  aliases?: string[];
  description?: string;
  /** Long help text shown by `<prefix>help <command>`; `{p}` is the prefix. */
  usage?: string;
  category?: string;
  /** Hides the command when it returns true (e.g. a web-class session). */
  hidden?: () => boolean;
  /** Reply sent instead of running the handler when `hidden` is true. */
  hiddenReply?: string;
  handler: (message: BotMessage, ctx: Ctx) => Promise<any>;
  // Warning: `before` runs before command parsing — ctx here has no command fields.
  before?: (message: BotMessage, ctx: any) => Promise<any>;
  parallel?: boolean; // skip the command gate — always run in parallel
}
