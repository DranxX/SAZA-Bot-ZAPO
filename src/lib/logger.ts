// By DranxX Creative

// Enabled with `bun run src/index.ts --debug` (or any arg --debug).
export const DEBUG_ENABLED = process.argv.some(a => a === '--debug');

// ANSI codes — zero dependency (zap template ships no chalk).
const TAG_COLORS: Record<string, string> = {
  cmd: '\x1b[92m\x1b[1m',
  msg: '\x1b[37m',
  img: '\x1b[94m',
  vid: '\x1b[94m',
  doc: '\x1b[94m',
  sticker: '\x1b[95m',
  audio: '\x1b[33m',
  react: '\x1b[93m',
  self: '\x1b[96m',
  SYSTEM: '\x1b[91m\x1b[1m',
  SESSION: '\x1b[96m\x1b[1m',
  SPAM: '\x1b[91m\x1b[1m',
  BAN: '\x1b[91m',
  DEBUG: '\x1b[90m',
};
const RESET = '\x1b[0m';

// logTag prints a colored "[tag]" followed by the message parts.
export function logTag(tag: string, ...parts: any[]): void {
  const c = TAG_COLORS[tag] ?? '';
  console.log(`${c}[${tag}]${RESET}`, ...parts);
}

// debugf prints a gray debug line only when --debug is enabled.
export function debugf(...parts: any[]): void {
  if (!DEBUG_ENABLED) return;
  console.log(`\x1b[90m[DEBUG]${RESET}`, ...parts);
}
