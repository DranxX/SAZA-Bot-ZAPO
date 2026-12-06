// By DranxX Creative
/**
 * Associated-message cache.
 *
 * One logical WhatsApp message can span several wire messages that only point
 * at each other through `messageContextInfo.messageAssociation`:
 *
 *   - live photo   → imageMessage (parent) + associatedChildMessage video (child)
 *   - HD upload    → SD parent + HD child
 *   - album        → albumMessage container + one message per item
 *   - photo poll   → poll message + pollCreationOptionImageMessage children
 *
 * Keeping children indexed by parent ID lets `.rawmsg` dump the whole logical
 * message and `.runraw` replay it in order. Rows are persisted in SQLite so a
 * live photo captured before a restart still replays afterwards.
 *
 * Sticker annotations are tracked separately: they reference a parent message
 * but are not part of its content, so `.rawmsg` lists them as extras.
 */
import { proto } from 'zapo-js';
import fs from 'node:fs';
import path from 'node:path';
import { getDB } from './sqlite.ts';

// AssociationType values (see MessageAssociation in the WA proto schema).
const ASSOC_STICKER_ANNOTATION = 11;

const TTL_MS = 24 * 60 * 60 * 1000; // 24h
const MAX_PARENTS = 500;
const MAX_CHILDREN_PER_PARENT = 50;

export interface RawPayload {
  id: string;
  message: any;
  index: number; // sender-provided messageIndex, or -1
}

interface Entry {
  id: string;
  bytes: Uint8Array;
  index: number;
  at: number;
}

const associated = new Map<string, Entry[]>();
const annotations = new Map<string, { bytes: Uint8Array; at: number }[]>();

let dbReady = false;
let db: any = null;

function database(): any {
  if (dbReady) return db;
  dbReady = true;
  try {
    fs.mkdirSync(path.join(process.cwd(), 'db', 'media'), { recursive: true });
    db = getDB('db/media/associated.db');
    db.exec(`
      CREATE TABLE IF NOT EXISTS associated_message (
        parent_id TEXT NOT NULL,
        child_id TEXT NOT NULL,
        message_index INTEGER NOT NULL DEFAULT -1,
        descriptor BLOB NOT NULL,
        expires_at INTEGER NOT NULL,
        PRIMARY KEY (parent_id, child_id)
      );
      CREATE TABLE IF NOT EXISTS message_annotation (
        parent_id TEXT NOT NULL,
        descriptor BLOB NOT NULL,
        expires_at INTEGER NOT NULL
      );
    `);
  } catch (err: any) {
    console.error('[assoc] open failed:', err.message);
    db = null;
  }
  return db;
}

/** Content-type key of a proto message, ignoring bookkeeping fields. */
function contentKey(msg: any): string {
  if (!msg) return '';
  return (
    Object.keys(msg).find(
      (k) =>
        (k === 'conversation' || k.includes('Message')) &&
        k !== 'senderKeyDistributionMessage' &&
        k !== 'messageContextInfo',
    ) || ''
  );
}

/**
 * Finds the message association on `message` or one wrapper level inside it —
 * disappearing chats and view-once messages wrap the real payload.
 */
export function associationOf(message: any): any | null {
  let cur = message;
  for (let depth = 0; depth < 6 && cur; depth++) {
    const assoc = cur.messageContextInfo?.messageAssociation;
    if (assoc) return assoc;
    const inner =
      cur.ephemeralMessage?.message ??
      cur.viewOnceMessage?.message ??
      cur.viewOnceMessageV2?.message ??
      cur.viewOnceMessageV2Extension?.message ??
      cur.documentWithCaptionMessage?.message;
    if (!inner) return null;
    cur = inner;
  }
  return null;
}

function assocIndexOf(assoc: any): number {
  const raw = assoc?.messageIndex;
  return typeof raw === 'number' ? raw : -1;
}

/** Stores a child message under the parent named by its association. */
export function rememberAssociated(id: string | undefined, message: any): void {
  if (!id || !message) return;
  const assoc = associationOf(message);
  if (!assoc) return;
  if (assoc.associationType === ASSOC_STICKER_ANNOTATION) return;
  const parentID = assoc.parentMessageKey?.id;
  if (!parentID || parentID === id) return;

  let bytes: Uint8Array;
  try {
    bytes = proto.Message.encode(message).finish();
  } catch {
    return;
  }
  if (!bytes?.length) return;
  const index = assocIndexOf(assoc);

  const store = database();
  if (store) {
    try {
      store
        .query(
          `INSERT INTO associated_message (parent_id, child_id, message_index, descriptor, expires_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(parent_id, child_id) DO UPDATE SET
             message_index = excluded.message_index,
             descriptor = excluded.descriptor,
             expires_at = excluded.expires_at`,
        )
        .run(parentID, id, index, bytes, Date.now() + TTL_MS);
    } catch (err: any) {
      console.error('[assoc] save failed:', err.message);
    }
  }

  if (associated.size >= MAX_PARENTS) prune();
  const entries = associated.get(parentID) ?? [];
  if (entries.some((e) => e.id === id)) return; // redelivery must not stack up
  if (entries.length >= MAX_CHILDREN_PER_PARENT) return;
  entries.push({ id, bytes, index, at: Date.now() });
  associated.set(parentID, entries);
}

/** Stores a sticker annotation under the parent message it is stacked on. */
export function rememberAnnotation(message: any): void {
  if (!message) return;
  const assoc = message.messageContextInfo?.messageAssociation;
  if (!assoc || assoc.associationType !== ASSOC_STICKER_ANNOTATION) return;
  const parentID = assoc.parentMessageKey?.id;
  if (!parentID) return;
  let bytes: Uint8Array;
  try {
    bytes = proto.Message.encode(message).finish();
  } catch {
    return;
  }
  if (!bytes?.length) return;

  const store = database();
  if (store) {
    try {
      store
        .query(
          `INSERT INTO message_annotation (parent_id, descriptor, expires_at) VALUES (?, ?, ?)`,
        )
        .run(parentID, bytes, Date.now() + TTL_MS);
    } catch (err: any) {
      console.error('[annot] save failed:', err.message);
    }
  }

  const entries = annotations.get(parentID) ?? [];
  entries.push({ bytes, at: Date.now() });
  annotations.set(parentID, entries);
}

/** Returns every child captured for a parent ID, ordered by messageIndex. */
export function lookupAssociated(parentID: string | undefined): RawPayload[] {
  if (!parentID) return [];
  const now = Date.now();
  const out: RawPayload[] = [];
  const seen = new Set<string>();

  const entries = (associated.get(parentID) ?? []).filter((e) => now - e.at <= TTL_MS);
  if (entries.length === 0) associated.delete(parentID);
  else associated.set(parentID, entries);

  for (const entry of entries) {
    try {
      out.push({ id: entry.id, message: proto.Message.decode(entry.bytes), index: entry.index });
      seen.add(entry.id);
    } catch {
      // Undecodable rows are skipped rather than failing the whole bundle.
    }
  }

  const store = database();
  if (store) {
    try {
      const rows = store
        .query(
          `SELECT child_id, message_index, descriptor FROM associated_message
           WHERE parent_id = ? AND expires_at > ? ORDER BY message_index ASC`,
        )
        .all(parentID, now) as any[];
      for (const row of rows) {
        if (seen.has(row.child_id)) continue;
        try {
          out.push({
            id: row.child_id,
            message: proto.Message.decode(row.descriptor),
            index: row.message_index ?? -1,
          });
        } catch {
          continue;
        }
      }
    } catch (err: any) {
      console.error('[assoc] load failed:', err.message);
    }
  }

  sortByIndex(out);
  return out;
}

/** Returns every annotation stacked on a parent ID. */
export function lookupAnnotations(parentID: string | undefined): any[] {
  if (!parentID) return [];
  const now = Date.now();
  const out: any[] = [];
  for (const entry of annotations.get(parentID) ?? []) {
    if (now - entry.at > TTL_MS) continue;
    try {
      out.push(proto.Message.decode(entry.bytes));
    } catch {
      continue;
    }
  }
  if (out.length > 0) return out;

  const store = database();
  if (store) {
    try {
      const rows = store
        .query(`SELECT descriptor FROM message_annotation WHERE parent_id = ? AND expires_at > ?`)
        .all(parentID, now) as any[];
      for (const row of rows) {
        try {
          out.push(proto.Message.decode(row.descriptor));
        } catch {
          continue;
        }
      }
    } catch {
      // Older rows may be missing; the in-memory copy above already returned.
    }
  }
  return out;
}

/** Orders payloads by the sender's messageIndex, keeping insertion order otherwise. */
function sortByIndex(payloads: RawPayload[]): void {
  if (payloads.length < 2) return;
  if (payloads.some((p) => p.index < 0)) return;
  payloads.sort((a, b) => a.index - b.index);
}

/** Drops expired rows and, when full, the oldest parent. */
function prune(): void {
  const now = Date.now();
  for (const [parentID, entries] of associated) {
    const kept = entries.filter((e) => now - e.at <= TTL_MS);
    if (kept.length === 0) associated.delete(parentID);
    else associated.set(parentID, kept);
  }
  if (associated.size < MAX_PARENTS) return;
  const oldest = associated.keys().next();
  if (!oldest.done) associated.delete(oldest.value);
}

/** Test/ops helper: forgets every cached association (not the SQLite rows). */
export function clearAssociated(): void {
  associated.clear();
  annotations.clear();
}

/** Test/ops helper: whether a wrapper carries a media payload. */
export function hasMediaPayload(message: any): boolean {
  return ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage'].some(
    (k) => !!message?.[k],
  );
}

/** Test/ops helper: content key of the payload, useful in assertions. */
export { contentKey };
