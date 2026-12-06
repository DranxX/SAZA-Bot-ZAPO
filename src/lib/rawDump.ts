// By DranxX Creative
/**
 * Cache of payloads dumped by `.rawmsg`, keyed by the ID of the message that
 * carries the dump. `.runraw` replays them by replying to that message, so the
 * quoted copy (which WhatsApp normalizes and truncates) is never the source.
 *
 * Each payload keeps its original message ID: replayed children need it to
 * point their association at the replayed parent.
 */
import { proto } from 'zapo-js';
import type { RawPayload } from './associatedCache.ts';

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_DUMPS = 200;

interface DumpEntry {
  payloads: { id: string; bytes: Uint8Array }[];
  at: number;
}

const dumps = new Map<string, DumpEntry>();

/** Stores the payloads shown in one `.rawmsg` reply. */
export function rememberRawDump(id: string | undefined, payloads: RawPayload[]): void {
  if (!id || payloads.length === 0) return;
  const entry: DumpEntry = { payloads: [], at: Date.now() };
  for (const payload of payloads) {
    if (!payload.message) continue;
    try {
      const bytes = proto.Message.encode(payload.message).finish();
      if (bytes?.length) entry.payloads.push({ id: payload.id, bytes });
    } catch {
      continue;
    }
  }
  if (entry.payloads.length === 0) return;
  if (dumps.size >= MAX_DUMPS) prune();
  dumps.set(id, entry);
}

/** Returns the payloads stored for a dump message ID. */
export function lookupRawDump(id: string | undefined): RawPayload[] {
  if (!id) return [];
  const entry = dumps.get(id);
  if (!entry) return [];
  if (Date.now() - entry.at > TTL_MS) {
    dumps.delete(id);
    return [];
  }
  const out: RawPayload[] = [];
  for (const payload of entry.payloads) {
    try {
      out.push({ id: payload.id, message: proto.Message.decode(payload.bytes), index: -1 });
    } catch {
      continue;
    }
  }
  return out;
}

/** Drops expired dumps and the oldest entry when full. */
function prune(): void {
  const cutoff = Date.now() - TTL_MS;
  for (const [id, entry] of dumps) {
    if (entry.at < cutoff) dumps.delete(id);
  }
  while (dumps.size >= MAX_DUMPS) {
    const oldest = dumps.keys().next();
    if (oldest.done) break;
    dumps.delete(oldest.value);
  }
}

/** Test/ops helper: current dump count. */
export function dumpCount(): number {
  return dumps.size;
}

/** Test/ops helper: clears every stored dump. */
export function clearRawDumps(): void {
  dumps.clear();
}
