# Creating Plugins (SAZA-Bot-TS-Zapo)

Plugin adalah file `.ts` (atau `.js`) di folder `plugins/` yang export default object. Scanner auto-load semua file saat startup dan hot-reload saat file berubah — tanpa restart.

---

## Template Minimal

```ts
// plugins/hello.ts
import type { Plugin } from '../src/lib/types.ts';

export default {
  command: ['hello', 'hi'],
  description: 'Reply dengan sapaan',
  category: 'info',
  handler: async (message, ctx) => {
    const { prefix } = ctx;
    await message.reply(`Hello! Ketik ${prefix}menu untuk lihat semua command.`);
  },
} satisfies Plugin;
```

Save, kirim `.hello`. Selesai.

---

## Struktur Plugin

| Property | Wajib | Tipe | Keterangan |
|----------|-------|------|------------|
| `command` | ✅ | `string \| string[]` | Nama command tanpa prefix. Multi-alias: `['ping', 'p']` |
| `handler` | ✅ | `async (message, ctx)` | Dipanggil saat command cocok |
| `description` | Disarankan | `string` | Muncul di `.menu` |
| `category` | Disarankan | `string` | `ai` / `info` / `utility` / `downloader` / `owner` / `hidden` |
| `before` | — | `async (message, ctx)` | Jalan di **setiap** pesan sebelum command dispatch |
| `parallel` | — | `boolean` | Lewati command gate — selalu paralel (command ringan) |

---

## Context (`ctx`)

| Field | Tipe | Keterangan |
|-------|------|------------|
| `sock` | `WaClient` | Client zapo — `sock.message`, `sock.group`, `sock.profile`, `sock.voip`, ... |
| `message` | wrapped event | `.reply()` `.react()` `.delete()` `.chat` `.sender` `.senderPhone` `.text` `.quoted` `.mentionedJid` `.event` |
| `prefix` | `string` | Prefix command saat ini (default `.`) |
| `args` | `string[]` | Argumen setelah command |
| `q` | `string` | Semua argumen digabung spasi |
| `budy` | `string` | Teks pesan lengkap termasuk prefix |
| `commandName` | `string` | Nama command yang cocok |
| `sender` | `string` | JID pengirim (participant di grup) |
| `senderPhone` | `string` | Nomor saja, di-resolve dari alternate PN saat JID utama LID |
| `isOwner` | `boolean` | Owner/bot identity (fromMe atau nomor match) |
| `isGroup` | `boolean` | Grup? |
| `groupMetadata` | `object` | Metadata grup ter-cache (single-flight + TTL 5 menit) |
| `pushname` | `string` | Nama tampilan pengirim |
| `_receivedAt` | `number` | `Date.now()` saat diterima — untuk hitung latency |

Catatan kirim pesan: `message.reply(text)` otomatis quote. Mention lewat
options zapo — `sock.message.send(chat, { type: 'text', text, }, { mentions: [...], quote: message.event })`.

---

## Runtime Guards — Anti-Spam, Command Gate & Cache

Tiga guard jalan di handler sebelum plugin dieksekusi. Semuanya bisa di-tune dari `config.json`:

```json
"antispam": { "enabled": true, "windowMs": 30000, "maxWarn": 4, "maxBan": 5, "banMs": 300000, "exemptOwner": true, "exemptPremium": false },
"commandGate": { "enabled": true, "maxConcurrentFree": 1, "freeMode": "queue", "maxQueue": 3, "queueTimeoutMs": 30000 }
```

- **Anti-spam (per contact)** — sliding window per pengirim. Lewat `maxWarn` → satu warning lalu silent-drop; mencapai `maxBan` → ban sementara. Exempt owner/premium bisa dikonfigurasi.
- **Command gate (tier-aware)** — free: maksimal `maxConcurrentFree` command jalan bersamaan per contact, kelebihan masuk antrean (`maxQueue`, `queueTimeoutMs`) atau ditolak (`freeMode: 'reject'`). Premium/owner: paralel tanpa antre. Anti-spam tetap berlaku di semua tier. Opt-out per plugin: `parallel: true`.
- **Single-flight + TTL cache** — `src/lib/singleflight.ts`: `cached(key, ttl, fn)`, `invalidate(key)`. Dipakai handler untuk group metadata; pakai juga untuk lookup mahal milikmu sendiri.

```ts
import { cached } from '../src/lib/singleflight.ts';
const meta = await cached('gm:' + chatJid, 300000, () => sock.group.queryGroupMetadata(chatJid));
```

---

## Hot-Reload

Watcher me-debounce event (150 ms per file, event terakhir menang) dan cek syntax tiap file (Bun transpiler scan) sebelum import — file rusak tidak menggantikan plugin lama.

---

## Calls (VoIP)

`src/lib/calls.ts` menyambungkan plugin `@zapo-js/voip` (ter-install sebagai dependency; native peers opsional hanya untuk media). Policy dari `config.json`:

```json
"calls": { "mode": "reject", "notifyOwner": true }
```

- `reject` — tolak otomatis panggilan masuk (default); `ignore` — biarkan berbunyi.
- `notifyOwner: true` — kirim mention panggilan tak terjawab ke nomor owner.

API programatik saat plugin aktif: `sock.voip.acceptCall(id)`, `sock.voip.rejectCall(id)`, `sock.voip.endCall(id)`, event `voip_call_incoming` / `voip_call_state` / `voip_call_ended`.

---

## AI Rich Response

`src/lib/messageBuilder.ts` adalah port builder AIRich — protobuf GenAI rich-response mentah WhatsApp dikirim lewat raw-proto path zapo:

```ts
import { AIRich } from '../src/lib/messageBuilder.ts';

const ai = new AIRich();
ai.setTitle('Demo').addText('Markdown *bold* dan [link](https://example.com)')
  .addCode('typescript', 'console.log("hi")')
  .addTable([['Key', 'Value'], ['name', 'SazaBot']])
  .addSuggest(['More', 'Info']);
await ai.send(sock, message.chat, { quoted: message });
```

Didukung: `addText` (hyperlink/citation/latex inline entities), `addCode`, `addTable`, `addSource`, `addTip`, `addSuggest`, `addImage` (URL passthrough), raw `addSubmessage`/`addSection`/`addNewLayout`. Belum diport: builder video/reels/product/post dan native-flow buttons (butuh backend media-upload/native-flow yang tidak diekspos typed send path zapo).

---

## Best Practices

1. Satu plugin satu file — kecuali alias (`['ping', 'stats']`).
2. `category` tepat — biar `.menu` terorganisir.
3. Guard `isOwner` untuk command admin — jangan hardcode nomor.
4. Pakai `senderPhone` untuk identitas per contact (sudah di-resolve LID kalau memungkinkan).
5. Command ringan tandai `parallel: true`; command berat (downloader) biarkan digate.
6. Try-catch di handler — jangan bikin bot crash.
7. Pakai `_receivedAt` untuk hitung latency.
8. `category: 'hidden'` kalau plugin hanya butuh hook `before`.
