// By DranxX Creative
/**
 * Per-contact command execution gate, tier-aware.
 * free tier: max N concurrent commands (default 1); overflow is queued
 * (bounded, with timeout) or rejected. premium/owner: always parallel, no queue.
 * Anti-spam is independent and stays applied to every tier.
 * Config via config.json "commandGate" (all fields optional, defaults below).
 */

const DEFAULTS = {
  enabled: true,
  maxConcurrentFree: 1,
  freeMode: 'queue',      // 'queue' | 'reject'
  maxQueue: 3,
  queueTimeoutMs: 30_000,
};

interface Lane { running: number; queue: Array<{ resolve: () => void; timer: any }> }

const lanes = new Map<string, Lane>(); // contact → lane

function err(code: string, message: string): Error {
  const e: any = new Error(message);
  e.code = code;
  return e;
}

function acquire(lane: Lane, cfg: any): Promise<void> {
  if (lane.running < cfg.maxConcurrentFree) { lane.running++; return Promise.resolve(); }
  if (cfg.freeMode === 'reject' || cfg.maxQueue <= 0) throw err('EBUSY', 'command gate busy');
  if (lane.queue.length >= cfg.maxQueue) throw err('EQUEUEFULL', 'command queue full');

  return new Promise((resolve, reject) => {
    const item = { resolve, timer: null as any };
    item.timer = setTimeout(() => {
      const i = lane.queue.indexOf(item);
      if (i !== -1) { lane.queue.splice(i, 1); reject(err('ETIMEDOUT', 'command queue timeout')); }
    }, cfg.queueTimeoutMs);
    lane.queue.push(item);
  });
}

// Note: a granted queue item keeps the lane's running count — release() hands the slot over.
function release(lane: Lane, contact: string): void {
  const next = lane.queue.shift();
  if (next) { clearTimeout(next.timer); next.resolve(); return; }
  lane.running--;
  if (lane.running <= 0 && lane.queue.length === 0) lanes.delete(contact);
}

export interface GateConfig { commandGate?: Record<string, any> }

export async function run(
  contact: string,
  tier: 'free' | 'premium',
  fn: () => Promise<any>,
  config: GateConfig = {},
  opts: { parallel?: boolean } = {},
): Promise<any> {
  const cfg: any = { ...DEFAULTS, ...((config && (config as any).commandGate) || {}) };
  if (!cfg.enabled || tier !== 'free' || opts.parallel) return fn();

  let lane = lanes.get(contact);
  if (!lane) { lane = { running: 0, queue: [] }; lanes.set(contact, lane); }
  await acquire(lane, cfg);
  try {
    return await fn();
  } finally {
    release(lane, contact);
  }
}
