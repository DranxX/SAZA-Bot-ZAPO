// By DranxX Creative
/**
 * Cache of payloads dumped by `.rawmsg`, keyed by the ID of the message that
 * carries the dump. `.runraw` replays them by replying to that message, so the
 * quoted copy (which WhatsApp normalizes and truncates) is never the source.
 *
 * Each payload keeps its original message ID: replayed children need it to
 * point their association at the replayed parent.
 *
 * The cache is on disk, not in memory: a restart used to lose every dump, and
 * the next `.runraw` answered "Payload JSON nggak ketemu" for a dump that was
 * still sitting right there in the chat.
 */
import { proto } from 'zapo-js';
import { getDB } from './sqlite.ts';
import type { RawPayload } from './associatedCache.ts';

const TTL_MS = 7 * 24 * 60 * 60 * 1000; // a week: dumps are tiny and often revisited
const MAX_DUMPS = 500;
const DB_PATH = 'db/media/rawdumps.db';

let db: ReturnType<typeof getDB> | null = null;

function database(): ReturnType<typeof getDB> | null {
  if (db) return db;
  try {
    db = getDB(DB_PATH);
    db.exec(`
      CREATE TABLE IF NOT EXISTS raw_dump (
        dump_id TEXT NOT NULL,
        idx INTEGER NOT NULL,
        message_id TEXT NOT NULL DEFAULT '',
        descriptor BLOB NOT NULL,
        expires_at INTEGER NOT NULL,
        PRIMARY KEY (dump_id, idx)
      );
      CREATE INDEX IF NOT EXISTS raw_dump_expiry ON raw_dump (expires_at);
    `);
    return db;
  } catch (err: any) {
    console.error('[rawdumps] open failed:', err?.message ?? err);
    db = null;
    return null;
  }
}

function prune(store: ReturnType<typeof getDB>, now: number): void {
  try {
    store.query('DELETE FROM raw_dump WHERE expires_at < ?').run(now);
    const row: any = store.query('SELECT COUNT(DISTINCT dump_id) AS n FROM raw_dump').get();
    const count = Number(row?.n ?? 0);
    if (count > MAX_DUMPS) {
      store
        .query(
          'DELETE FROM raw_dump WHERE dump_id IN (SELECT dump_id FROM raw_dump GROUP BY dump_id ORDER BY MAX(expires_at) ASC LIMIT ?)',
        )
        .run(count - MAX_DUMPS);
    }
  } catch {
    // Pruning is housekeeping; a failure must never block a dump.
  }
}

/** Stores the payloads shown in one `.rawmsg` reply. */
export function rememberRawDump(id: string | undefined, payloads: RawPayload[]): void {
  if (!id || !Array.isArray(payloads) || payloads.length === 0) return;
  const store = database();
  if (!store) return;

  const now = Date.now();
  const expires = now + TTL_MS;
  const rows: { id: string; bytes: Uint8Array; index: number }[] = [];
  for (const [index, payload] of payloads.entries()) {
    if (!payload?.message) continue;
    try {
      const bytes = proto.Message.encode(payload.message).finish();
      if (bytes?.length) rows.push({ id: payload.id || '', bytes, index });
    } catch {
      continue;
    }
  }
  if (rows.length === 0) return;

  try {
    // Replace, not append: re-running .rawmsg on the same bundle must not
    // duplicate payloads when .runraw replays them.
    store.query('DELETE FROM raw_dump WHERE dump_id = ?').run(id);
    for (const row of rows) {
      store
        .query('INSERT INTO raw_dump (dump_id, idx, message_id, descriptor, expires_at) VALUES (?, ?, ?, ?, ?)')
        .run(id, row.index, row.id, row.bytes, expires);
    }
    prune(store, now);
  } catch (err: any) {
    console.error('[rawdumps] store failed:', err?.message ?? err);
  }
}

/** Returns the payloads stored for a dump message ID. */
export function lookupRawDump(id: string | undefined): RawPayload[] {
  if (!id) return [];
  const store = database();
  if (!store) return [];

  let rows: any[] = [];
  try {
    rows = store
      .query('SELECT message_id, descriptor FROM raw_dump WHERE dump_id = ? AND expires_at >= ? ORDER BY idx ASC')
      .all(id, Date.now()) as any[];
  } catch {
    return [];
  }

  const out: RawPayload[] = [];
  for (const row of rows) {
    try {
      const bytes = row.descriptor instanceof Uint8Array ? row.descriptor : new Uint8Array(row.descriptor);
      out.push({ id: row.message_id || '', message: proto.Message.decode(bytes), index: -1 });
    } catch {
      continue;
    }
  }
  return out;
}

/** Test/ops helper: current dump count. */
export function dumpCount(): number {
  const store = database();
  if (!store) return 0;
  try {
    const row: any = store
      .query('SELECT COUNT(DISTINCT dump_id) AS n FROM raw_dump WHERE expires_at >= ?')
      .get(Date.now());
    return Number(row?.n ?? 0);
  } catch {
    return 0;
  }
}

/** Test/ops helper: clears every stored dump. */
export function clearRawDumps(): void {
  const store = database();
  if (!store) return;
  try {
    store.query('DELETE FROM raw_dump').run();
  } catch {
    // nothing to clear
  }
}
