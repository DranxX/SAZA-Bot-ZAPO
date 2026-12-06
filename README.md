<p align="center">
  <img src="https://files.catbox.moe/l09mf0.png" width="120" alt="SazaBot" />
</p>
<h1 align="center">Saza-Bot Whatsapp</h1>
<p align="center">
  WhatsApp bot powered by <strong><a href="https://zapo.to">zapo</a></strong> — full TypeScript on Bun, JS and TS plugins auto-loaded.
  <br/>Drop a <code>.ts</code> file in <code>plugins/</code> → hot-reloaded on save. No rebuild, no restart.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/ts-full--typescript-blue" alt="Full TypeScript" />
  <img src="https://img.shields.io/badge/bun-required-orange" alt="Bun" />
  <img src="https://img.shields.io/badge/zapo-powered-25D366" alt="zapo" />
  <img src="https://img.shields.io/badge/session-SQLite-green" alt="SQLite session" />
  <img src="https://img.shields.io/badge/license-MIT-lightgrey" alt="MIT" />
</p>

---

[`Versi Bahasa Indonesia`](README_ID.md)

## ⚡ What is Saza?

**SAZA (Smart Assistant with Zero-delay Answer)** is a lightweight WhatsApp bot template built on a _persistent connection_ and _multi-layer caching_ architecture. Group metadata, LID ↔ phone identity resolution, plugin lookups and single-flight guards are cached in memory, so the first answer is already fast and the next ones are near-instant.

This build talks to WhatsApp through [**zapo**](https://zapo.to), a TypeScript WhatsApp Web implementation with typed events and a first-class media/session layer. Everything here is plain TypeScript running on Bun — no bundler, no transpile step, no `tsx`.

<table align="center">
  <tr>
    <td align="center">
      <img src="assets/ping.jpeg" width="200" alt="SazaBot ping — response speed">
      <br>
      <sub><b>⚡Super Fast Answer⚡</b></sub>
    </td>
    <td align="center">
      <img src="assets/airich.jpeg" height="200" alt="SazaBot AI Rich">
      <br>
      <sub><b>Meta AI Style</b></sub>
    </td>
  </tr>
</table>

<img src='https://i.imgur.com/LyHic3i.gif' width="100%"/>

## 📦 Install

### Requirements

- **[Bun](https://bun.sh) 1.1+** — required, not optional
- **git** (for cloning)
- **ffmpeg + ffprobe** on `PATH` for the sticker commands (`.s`, `.toimg`, `.togif`, `.tovid`)

> Node.js is **not supported**. The bot uses `bun:sqlite`, `Bun.Transpiler` for the plugin syntax pre-check, and `Bun.serve` for the passkey bridge.

>
> **Not sure what your runtime is?** `npm run preflight` (plain JS, runs on Node too) prints either `✔ Bun 1.4.4` or the exact reason the bot cannot start here, plus the two templates that do run on a Node-only panel.
>
> **Termux / Android:** Bun has no Android build yet, so this template cannot run there today. If you need a phone-class device, use **[SAZA-Bot-Go](../SAZA-Bot-Go)** (single static binary, `CGO_ENABLED=0`) or **[SAZA-Bot-Baileys](../SAZA-Bot-Baileys)** (Node, with SQLite WASM fallback and an ffmpeg image fallback) instead.

```bash
git clone <repo-url> sazabot
cd sazabot
bun install
cp config_example.json config.json   # fill in owner + bot numbers
bun start
```

Scan the QR printed in the terminal, or set `loginMethod` to `pairs` for an 8-character code. Sessions live in `.auth/state.sqlite` — delete that folder to re-pair.

| Script | Purpose |
|---|---|
| `bun start` | Run the bot |
| `bun run start:dev` | Run with `--watch` (restart on source change) |
| `bun run check` | Bundle check — fails on an unresolved import or syntax error |
| `bun run typecheck` | `tsc --noEmit` |
| `bun test` | Unit tests (guards, bundle, sticker set, theme) |

### Documentation

| Document | Description |
|---|---|
| [`docs/eng/creating-plugins.md`](docs/eng/creating-plugins.md) | Plugin guide — plugin object, `ctx` reference, sending messages, runtime guards, calls, AI Rich, hot-reload |
| [`docs/eng/message-inspection.md`](docs/eng/message-inspection.md) | Raw payload inspection and replay — `.rawmsg`, `.runraw`, `.rstc` annotations, `.tema` group theme, `.rvo` view-once gate |
| [`docs/id/creating-plugins.md`](docs/id/creating-plugins.md) | Indonesian plugin guide |
| [`docs/id/message-inspection.md`](docs/id/message-inspection.md) | Indonesian protocol guide |

---

## 📋 Config — `config.json`

Copy `config_example.json` and edit it. Phone numbers are digits only — no `+`, no spaces.

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | string | No | Bot display name in the menu and banner |
| `owner` | string | **Yes** | Your number — unlocks every owner command (e.g. `6289876543210`) |
| `bot` | string | For pairing | Bot number. Used for the pairing code and for owner detection |
| `prefix` | string | No | Command prefix, default `.` |
| `status` | string | No | `public` (default), `ponly` (private chats), `gonly` (groups), `self` (owner + bot) |
| `loginMethod` | string | No | `qr` (default) or `pairs` |
| `pairscode` | string | No | Custom 8-character pairing code, only used with `loginMethod: pairs` |
| `pairClient` | string | No | Session class fixed at link time: `web` (default), `android`, `smb_android`. See [View-once](#view-once-rvo) |
| `passkeyHosts` | string[] | No | Extra hostnames/addresses offered to a passkey ceremony (VM behind NAT) |

### Anti-spam (`antispam`)

| Field | Default | Description |
|---|---|---|
| `enabled` | `true` | Count prefixed commands per contact |
| `windowMs` | `30000` | Sliding window length |
| `maxWarn` | `4` | Commands in the window before the warning |
| `maxBan` | `5` | Commands in the window before the temporary ban |
| `banMs` | `300000` | Temporary ban length (5 minutes) |
| `exemptOwner` | `true` | Owner never counts |
| `exemptPremium` | `false` | Premium users still count |

### Command gate (`commandGate`)

| Field | Default | Description |
|---|---|---|
| `enabled` | `true` | One running command per contact for the free tier |
| `maxConcurrentFree` | `1` | Free-tier concurrency |
| `freeMode` | `queue` | `queue` waits, `reject` answers `EBUSY` |
| `maxQueue` | `3` | Queue depth per contact |
| `queueTimeoutMs` | `30000` | How long a queued command waits |

Owner and premium commands run in parallel and bypass the queue.

### Calls (`calls`)

| Field | Default | Description |
|---|---|---|
| `mode` | `reject` | `reject` declines the call, `ignore` leaves it ringing |
| `notifyOwner` | `true` | Tell the owner who called |

> `autoread` and `markdown` are accepted for parity with the JS template; this build does not issue read receipts or transform text itself.

---

### Login Methods

**QR code** (default):

```
[boot] scan QR di bawah:
▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄
█ ▄▄▄▄▄ █ ▀▀▄ ██▄██ ▄▄▄▄▄ █
█ █   █ ███ ▄▄ ▄  █ █   █ █
█ █▄▄▄█ █ ▄▄ █▄▄███ █▄▄▄█ █
...
```

WhatsApp → Settings → Linked Devices → Link a Device → scan.

**Pairing code:**

```json
{ "loginMethod": "pairs", "bot": "6281234567890", "pairscode": "SAZA-VTS1" }
```

```
[boot] kode pairing: SAZA-VTS1
```

Enter it in WhatsApp → Linked Devices → Link with phone number.

### Passkey accounts

Some numbers force a WebAuthn passkey instead of a QR. The bot starts a local bridge on port `46405`, prints a `https://web.whatsapp.com/?drx-passkey=…` link, and waits. Open that link in a browser with the [shared Session-Helper extension](https://github.com/DranxX/Session-Helper) loaded. Works for `qr` and `pairs` alike.

Behind NAT, list the reachable address in `passkeyHosts` (e.g. `["203.0.113.10"]`) so the printed link carries a host the browser can actually open. The port must be reachable from that browser.

### View-once (RVO)

`pairClient` selects the identity used at link time: `web` (default), `android`, or `smb_android`. WhatsApp only fans view-once media out to phone-class companions, so a `web` session receives an empty envelope and `.rvo` stays hidden.

The class is recorded when the companion is linked — changing `pairClient` afterwards does nothing until you delete `.auth/` and pair again. WhatsApp Business accounts reject `android` with *"You can only link to another WhatsApp Business app"*; that is an account policy limit, not a bot bug. `smb_android` is the Business-compatible phone class.

### Session compatibility

`.auth/state.sqlite` is zapo's own schema. It cannot read the whatsmeow database used by **Drx-Bot / SAZA-Bot-Go** (`db/session/template-session.db`) or Baileys' `db/session/session.db`, so this template always needs its own login.

---

## 📋 Commands

| Command | Category | Description |
|---------|----------|-------------|
| `.ping` / `.stats` / `.status` | utility | Latency, CPU, RAM, platform, uptime |
| `.menu` / `.help [command]` | info | Command list by category, or one command in detail |
| `.profile` | info | Your premium status + credits |
| `.msgbuild` / `.airich` | info | Demo of the AI Rich / interactive message builder |
| `.hello` / `.hi` | info | Minimal TypeScript plugin |
| `$ <command>` | owner | Run a shell command (30-second timeout) |
| `.set <public\|ponly\|gonly\|self>` | owner | Change the status mode |
| `.set self -gc [on\|off]` | owner | Per-group self mode — this group only answers the owner |
| `.setp <prefix>` / `.setprefix` | owner | Change and persist the prefix |
| `.ban` / `.unban` / `.listban` | owner | Ban management (`s`, `m`, `h`, `d` durations, default permanent) |
| `.addprem` / `.delprem` / `.listprem` | owner | Premium access with monthly credits |
| `.addcredit` / `.decredit` / `.setcredit` | owner | Adjust a premium user's credit balance |
| `.s` / `.toimg` / `.togif` / `.tovid` | sticker | Image/video/GIF ↔ sticker conversions (Lottie and sound stickers included) |
| `.rstc [nomor\|all]` | utility | React to a message with a saved sticker (sticker annotation) |
| `.rstc --set` / `add` / `--reset` | utility | Owner: build, extend or clear the sticker set |
| `.rvo` / `.reveal` / `.resend` | owner | Re-send quoted media, including view-once (needs a phone-class session) |
| `.tema <warna\|#hex>` / `bubble` / `reset` | group | Beta: change a group's wallpaper and bubble scheme (group admin) |
| `.rawmsg` | owner | Dump the raw payload of a replied message plus its associated children |
| `.runraw [nomor]` | owner | Re-send a `.rawmsg` dump, bundle included (live photo, HD, album) |
| `.dbcheck` / `.dbstatus` | owner | Database health: size, tables, rows, journal mode, integrity check |

Targets can be given by replying to a message, mentioning `@user`, or typing the number directly; in a private chat the other participant is the default target. `<prefix>help <command>` prints the full usage of one command.

### Message inspection and replay

A live photo is an image plus an associated video message, an HD upload is an SD parent plus an HD child, and an album is a container plus one message per item. A plain JSON dump loses half of that, so the bot indexes every associated child it receives and persists the index in `db/media/associated.db`:

```
.rawmsg          → JSON dump (root + children + annotations)
.runraw          → replay the whole bundle, rewriting parent IDs
.runraw 2        → replay only the second payload
```

See [`docs/eng/message-inspection.md`](docs/eng/message-inspection.md) for the association table, storage layout and known limits.

---

### Log Format

```
[boot] connected
[plugin] tema.ts → tema
[cmd] ping 6289876543210 (dm)
[msg] hello there | William
[RSTC] done 1/1 chat=… parent=…
```

`[cmd]` lines name the command, the resolved sender and the chat type. Sticker, reaction and protocol messages are logged and then dropped before the command pipeline. Run with `--debug` for the verbose path (`[msg]`, dedup drops, guard decisions).

### Ban system

SQLite (`db/banned/banned.db`) with multi-alias matching — phone, LID and JID aliases share one record, so a user cannot dodge a ban by switching identity. Expired bans are cleaned on read.

```text
.ban @user 1h     → ban for one hour
.ban @user 7d     → ban for seven days
.ban @user        → permanent ban
.unban @user      → remove the ban
.listban          → show every active ban
```

### Premium system

SQLite (`db/premium/premium.db`). Premium users get **10 credits per calendar month**, reset lazily the first time the record is touched in a new period — no cron, no scheduled job.

```text
.addprem @user 30d   → premium for 30 days
.addprem @user       → permanent premium
.listprem            → premium users, expiry and credits
.addcredit @user 5   → top up credits
```

### Session and reconnection

- Session, Signal keys and app state live in `.auth/state.sqlite`.
- Reconnects use exponential backoff (1s → 2s → … → 30s, 10 attempts) and are debounced so a flapping connection cannot start two loops.
- On logout the bot stops and asks for a fresh login; delete `.auth/` to switch accounts.

---

## 💾 Persistence

```text
db/
├── banned/banned.db             # Bans (phone + LID + JID aliases)
├── premium/premium.db           # Premium users, credits, periods
├── media/associated.db          # Associated children (live photo, HD, album)
├── sticker/react-stickers.json  # Owner reaction stickers (descriptors only)
└── self/self-groups.json        # Per-group self mode

.auth/state.sqlite               # WhatsApp session (never share this file)
```

No media bytes are stored — only protos and descriptors.

---

## 🏗 Architecture

```text
start()
  ├── createStore()             → SQLite auth/signal/appstate/messages providers
  ├── new WaClient()            → zapo client, optional VoIP plugin, passkey bridge
  ├── loadAllPlugins()          → scan plugins/*.ts + plugins/*.js
  ├── watchPlugins()            → chokidar hot-reload (add/change/unlink)
  └── client.on('message')
        ├── dedup by chat + message id
        ├── remember arrival payload (media cache)
        ├── index associated children + sticker annotations
        ├── capture an armed `.rstc --set` sticker
        └── msgHandler()
              ├── group metadata (single-flight, 5 min TTL)
              ├── sender resolution (LID → phone, alt JIDs)
              ├── owner / admin flags
              ├── status filter (public / ponly / gonly / self)
              ├── ban check, self-group gate
              ├── prefix parse (`$ ` for owner)
              ├── plugin lookup → hidden gate
              ├── anti-spam → command gate (free queue, premium parallel)
              └── plugin.handler(message, ctx)
```

---

## 📁 Directory Structure

```text
sazabot/
├── src/
│   ├── index.ts                # Entry point — client, login, reconnect, message loop
│   ├── handler.ts              # Pipeline — guards, admin flags, dispatch
│   └── lib/
│       ├── config.ts           # Config loader + live singleton + save
│       ├── messages.ts         # Event → BotMessage wrapper, sender identity
│       ├── pluginLoader.ts     # JS/TS scanner, syntax pre-check, hot-reload
│       ├── messageBuilder.ts   # AI Rich / interactive message builders
│       ├── mediaTools.ts       # ffmpeg conversions (sticker, gif, audio)
│       ├── stickerOps.ts       # Sticker command implementations (convert, sound sticker)
│       ├── stickerProto.ts     # Sound-sticker field 26 + annotation envelope
│       ├── reactSticker.ts     # Owner reaction sticker set
│       ├── rstcFlow.ts         # `.rstc --set` capture flow
│       ├── associatedCache.ts  # Associated children index (SQLite)
│       ├── rawBundle.ts        # Bundle assembly + enrichment
│       ├── rawDump.ts          # `.rawmsg` dump cache
│       ├── rawJson.ts          # JSON payload parsing / rendering
│       ├── chatTheme.ts        # Group theme payload + wallpaper upload
│       ├── mediaCache.ts       # Arrival payload snapshot
│       ├── banStore.ts         # Bans (SQLite)
│       ├── premiumStore.ts     # Premium + credits (SQLite)
│       ├── antispam.ts         # Sliding-window anti-spam
│       ├── commandGate.ts      # Free queue / premium parallel
│       ├── singleflight.ts     # TTL cache + request coalescing
│       ├── passkey.ts          # WebAuthn bridge for passkey accounts
│       ├── clientmode.ts       # Session class (web / android / smb_android)
│       ├── calls.ts            # VoIP policy
│       ├── selfGroup.ts        # Per-group self mode
│       └── logger.ts           # Coloured `[tag]` logging + --debug
├── plugins/                    # One file = one command (auto-loaded)
├── docs/{eng,id}/              # Plugin guide, protocol guide
├── test/                       # bun:test suites
├── config_example.json
└── package.json
```

---

## ⚠️ Compatibility Notes

- **Bun only.** `bun:sqlite`, `Bun.Transpiler` and `Bun.serve` are used directly.
- **The session is not portable.** zapo's `.auth/state.sqlite` cannot be read by Baileys or whatsmeow bots, and vice versa.
- **`pairClient` cannot be changed after linking** — delete `.auth/` and pair again.
- **View-once needs a phone-class session.** On `web`, `.rvo` is hidden and replies with the reason instead of pretending.
- **`.tema` is beta.** It sends the same `CHAT_THEME_SETTING` payload the official clients send and uploads the wallpaper to `mms/chat-wallpaper-image`; only the official clients are proven renderers.
- **Sticker commands need ffmpeg/ffprobe.** Without them the commands reply with the missing-binary error instead of failing silently.
- **Sibling templates.** [SAZA-Bot-Go](../SAZA-Bot-Go) (whatsmeow) and [SAZA-Bot-Baileys](../SAZA-Bot-Baileys) carry the same command set on different libraries; Drx-Bot keeps the private extras.

---

## 📄 License

MIT — free for personal and commercial use. Base built by **[@DranxX](https://github.com/DranXX)**.

Powered by [zapo](https://zapo.to) · SQLite via `bun:sqlite` · TypeScript on [Bun](https://bun.sh)
