#!/usr/bin/env node
/**
 * Runtime preflight — plain JavaScript on purpose.
 *
 * This template is Bun-only: it uses Bun.Transpiler (plugin syntax pre-check),
 * Bun.serve (the passkey bridge) and bun:sqlite. On Node, `node src/index.ts`
 * fails deep inside the module loader with something like
 *
 *   ERR_UNSUPPORTED_ESM_URL_SCHEME: Received protocol 'bun:'   (or)
 *   Cannot find module 'bun:sqlite'
 *
 * which says nothing about the real problem. Run this file first on a panel:
 *
 *   node scripts/preflight.mjs
 *
 * Exit code 0 means the current runtime can start the bot.
 */
const red = (s) => `\u001b[31m${s}\u001b[0m`;
const green = (s) => `\u001b[32m${s}\u001b[0m`;
const gray = (s) => `\u001b[90m${s}\u001b[0m`;

const isBun = typeof Bun !== 'undefined';

if (isBun) {
  const major = Number(String(Bun.version).split('.')[0]);
  const minor = Number(String(Bun.version).split('.')[1] || 0);
  if (major < 1 || (major === 1 && minor < 1)) {
    console.error(red(`✖ Bun ${Bun.version} terlalu lama, butuh Bun >= 1.1`));
    console.error(gray('  curl -fsSL https://bun.sh/install | bash'));
    process.exit(1);
  }
  console.log(green(`✔ Bun ${Bun.version} — jalankan: bun run start`));
  process.exit(0);
}

console.error('');
console.error(red('✖ SAZA-Bot-Zapo butuh Bun, runtime ini bukan Bun.'));
console.error(gray(`  terdeteksi: node ${process.version} (${process.platform}/${process.arch})`));
console.error('');
console.error('  Kalau panel-nya bisa memasang Bun:');
console.error('    curl -fsSL https://bun.sh/install | bash');
console.error(gray('    bun install && bun run start'));
console.error('');
console.error('  Kalau panel-nya hanya menyediakan Node, pakai template yang memang Node-friendly:');
console.error(gray('    SAZA-Bot-Baileys   Node + node:sqlite / SQLite WASM, fallback gambar ffmpeg'));
console.error(gray('    SAZA-Bot-Go        satu binary statis, tanpa runtime JS'));
console.error('');
process.exit(1);
