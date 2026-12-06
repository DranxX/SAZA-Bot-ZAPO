# Creating Plugins (SAZA-Bot-TS-Zapo)

A plugin is a `.ts` (or `.js`) file in the `plugins/` folder exporting a default object. The scanner auto-loads every file on startup and hot-reloads on change — no restart needed.

---

## Minimal Template

```ts
// plugins/hello.ts
import type { Plugin } from '../src/lib/types.ts';

export default {
  command: ['hello', 'hi'],
  description: 'Reply with a greeting',
  category: 'info',
  handler: async (message, ctx) => {
    const { prefix } = ctx;
    await message.reply(`Hello! Type ${prefix}menu to see all commands.`);
  },
} satisfies Plugin;
```

Save, send `.hello`. Done.

---

## Plugin Structure

| Property | Required | Type | Description |
|----------|----------|------|-------------|
| `command` | ✅ | `string \| string[]` | Command name without prefix. Multi-alias: `['ping', 'p']` |
| `handler` | ✅ | `async (message, ctx)` | Called when the command matches |
| `description` | Recommended | `string` | Shown in `.menu` |
| `category` | Recommended | `string` | `ai` / `info` / `utility` / `downloader` / `owner` / `hidden` |
| `before` | — | `async (message, ctx)` | Runs on **every** message, before command dispatch |
| `parallel` | — | `boolean` | Skip the command gate — always run in parallel (light commands) |

---

## Context (`ctx`)

| Field | Type | Description |
|-------|------|-------------|
| `sock` | `WaClient` | zapo client — `sock.message`, `sock.group`, `sock.profile`, `sock.voip`, ... |
| `message` | wrapped event | `.reply()` `.react()` `.delete()` `.chat` `.sender` `.senderPhone` `.text` `.quoted` `.mentionedJid` `.event` |
| `prefix` | `string` | Current command prefix (default `.`) |
| `args` | `string[]` | Arguments after the command |
| `q` | `string` | All arguments joined with spaces |
| `budy` | `string` | Full message text including prefix |
| `commandName` | `string` | Matched command name |
| `sender` | `string` | Sender JID (participant in groups) |
| `senderPhone` | `string` | Digits-only phone, resolved from the PN alternate when the primary JID is a LID |
| `isOwner` | `boolean` | Owner/bot identity (fromMe or number match) |
| `isGroup` | `boolean` | Group chat? |
| `groupMetadata` | `object` | Cached group metadata (single-flight + 5 min TTL) |
| `pushname` | `string` | Sender display name |
| `_receivedAt` | `number` | `Date.now()` when received — for latency |

Sending notes: `message.reply(text)` quotes automatically. Mentions go through
zapo options — `sock.message.send(chat, { type: 'text', text, }, { mentions: [...], quote: message.event })`.

---

## Runtime Guards — Anti-Spam, Command Gate & Cache

Three guards run in the handler before your plugin executes. Everything is tunable from `config.json`:

```json
"antispam": { "enabled": true, "windowMs": 30000, "maxWarn": 4, "maxBan": 5, "banMs": 300000, "exemptOwner": true, "exemptPremium": false },
"commandGate": { "enabled": true, "maxConcurrentFree": 1, "freeMode": "queue", "maxQueue": 3, "queueTimeoutMs": 30000 }
```

- **Anti-spam (per contact)** — sliding window per sender. Above `maxWarn` → one warning then silent drops; at `maxBan` → temporary ban. Owner/premium exemptions configurable.
- **Command gate (tier-aware)** — free: max `maxConcurrentFree` running commands per contact, overflow queued (`maxQueue`, `queueTimeoutMs`) or rejected (`freeMode: 'reject'`). Premium/owner: parallel, no queue. Anti-spam applies to every tier. Per-plugin opt-out: `parallel: true`.
- **Single-flight + TTL cache** — `src/lib/singleflight.ts`: `cached(key, ttl, fn)`, `invalidate(key)`. Used by the handler for group metadata; use it for your own expensive per-contact lookups.

```ts
import { cached } from '../src/lib/singleflight.ts';
const meta = await cached('gm:' + chatJid, 300000, () => sock.group.queryGroupMetadata(chatJid));
```

---

## Hot-Reload

The watcher debounces events (150 ms per file, last event wins) and syntax-checks each file (Bun transpiler scan) before import — a broken file keeps the previously loaded version.

---

## Calls (VoIP)

`src/lib/calls.ts` wires the `@zapo-js/voip` plugin (installed as a dependency; optional native peers are needed only for media). Policy from `config.json`:

```json
"calls": { "mode": "reject", "notifyOwner": true }
```

- `reject` — auto-reject incoming calls (default); `ignore` — leave ringing.
- `notifyOwner: true` — send a missed-call mention to the owner number.

Programmatic API when the plugin is active: `sock.voip.acceptCall(id)`, `sock.voip.rejectCall(id)`, `sock.voip.endCall(id)`, events `voip_call_incoming` / `voip_call_state` / `voip_call_ended`.

---

## AI Rich Response

`src/lib/messageBuilder.ts` ports the AIRich builder — raw WhatsApp GenAI rich-response protobuf sent through zapo's raw-proto path:

```ts
import { AIRich } from '../src/lib/messageBuilder.ts';

const ai = new AIRich();
ai.setTitle('Demo').addText('Markdown *bold* and [links](https://example.com)')
  .addCode('typescript', 'console.log("hi")')
  .addTable([['Key', 'Value'], ['name', 'SazaBot']])
  .addSuggest(['More', 'Info']);
await ai.send(sock, message.chat, { quoted: message });
```

Supported: `addText` (hyperlinks/citations/latex inline entities), `addCode`, `addTable`, `addSource`, `addTip`, `addSuggest`, `addImage` (URL passthrough), raw `addSubmessage`/`addSection`/`addNewLayout`. Not ported: video/reels/product/post builders and native-flow buttons (they need a media-upload/native-flow backend that zapo's typed send path does not expose).

---

## Best Practices

1. One plugin per file — except aliases (`['ping', 'stats']`).
2. Use the right `category` — keeps `.menu` organized.
3. Guard with `isOwner` for admin commands — never hardcode numbers.
4. Use `senderPhone` for per-contact identity (already LID-resolved when possible).
5. Mark light commands `parallel: true`; leave heavy commands (downloaders) gated.
6. Try-catch in handler — don't crash the bot.
7. Use `_receivedAt` to calculate command latency.
8. `category: 'hidden'` if the plugin only needs a `before` hook.
