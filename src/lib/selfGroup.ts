// By DranxX Creative
/**
 * Per-group self mode. A group listed here only accepts commands from the
 * owner (or the bot itself); every other group is unaffected.
 *
 * Persisted as a tiny JSON map in `db/self/self-groups.json`. The file is read
 * once at import and rewritten synchronously on change — the write is rare
 * (an owner toggle) and keeping it sync removes any read-after-write race.
 */
import fs from 'node:fs';
import path from 'node:path';

const FILE = path.join(process.cwd(), 'db', 'self', 'self-groups.json');

let groups: Record<string, number> = load();

function load(): Record<string, number> {
  try {
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function persist(): void {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(groups, null, 2));
  } catch (err: any) {
    console.error('[selfGroup] persist failed:', err.message);
  }
}

/** Records or clears self mode for one group chat (full JID). */
export function setSelfGroup(chat: string, on: boolean): void {
  if (!chat) return;
  if (on) groups[chat] = Date.now();
  else delete groups[chat];
  persist();
}

/** Reports whether the given chat (full JID) is in self mode. */
export function isSelfGroup(chat: string): boolean {
  return !!chat && Object.prototype.hasOwnProperty.call(groups, chat);
}

/** Every group currently in self mode. */
export function listSelfGroups(): string[] {
  return Object.keys(groups);
}
