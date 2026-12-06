// By DranxX Creative
/**
 * In-memory snapshot of recently received payloads, keyed by message ID.
 *
 * WhatsApp normalizes quoted copies: text collapses to `conversation`, media
 * descriptors lose their URL, and sound-sticker audio is stripped. The arrival
 * payload is therefore the only faithful source for `.rawmsg` and for
 * recovering a quoted sticker's audio.
 *
 * Payloads are stored as encoded protobuf bytes (not object references) so the
 * cache cannot be mutated by later processing, and a hard cap keeps a busy
 * group from growing the heap without bound.
 */
import { proto } from 'zapo-js';

const TTL_MS = 2 * 60 * 60 * 1000; // 2h
const MAX_ENTRIES = 1000;

interface CacheEntry {
  bytes: Uint8Array;
  at: number;
}

const cache = new Map<string, CacheEntry>();

function prune(): void {
  const cutoff = Date.now() - TTL_MS;
  for (const [id, entry] of cache) {
    if (entry.at < cutoff) cache.delete(id);
  }
  // Map preserves insertion order; drop oldest until under the cap.
  while (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next();
    if (oldest.done) break;
    cache.delete(oldest.value);
  }
}

/** Stores a raw incoming payload. Never throws. */
export function remember(id: string | undefined, message: any): void {
  if (!id || !message) return;
  try {
    const bytes = proto.Message.encode(message).finish();
    if (!bytes?.length) return;
    if (cache.size >= MAX_ENTRIES) prune();
    cache.set(id, { bytes, at: Date.now() });
  } catch {
    // Best-effort: the quoted copy still works as a fallback.
  }
}

/** Returns the decoded payload for a message ID, or null when absent/expired. */
export function lookup(id: string | undefined): any | null {
  if (!id) return null;
  const entry = cache.get(id);
  if (!entry) return null;
  if (Date.now() - entry.at > TTL_MS) {
    cache.delete(id);
    return null;
  }
  try {
    return proto.Message.decode(entry.bytes);
  } catch {
    return null;
  }
}

/** Test/ops helper: current entry count. */
export function size(): number {
  return cache.size;
}
