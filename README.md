# SAZA-Bot-TS-Zapo

WhatsApp bot template with a plugin system, AI Rich Response, runtime guards and VoIP call support — **full TypeScript on Bun, powered by [zapo](https://zapo.to)**.

## Features

- **Plugin system** — drop a `.ts` file in `plugins/`, hot-reload with syntax pre-check and debounced reloads
- **Runtime guards** — per-contact anti-spam (sliding window), tier-aware command gate (free = queue, premium = parallel), single-flight + TTL cache
- **AI Rich Response** — Meta AI-style rich messages (markdown, code highlight, tables, latex, suggestions) via raw protobuf
- **VoIP calls** — `@zapo-js/voip` wired with a configurable policy (auto-reject / ignore + owner notification)
- **SQLite stores** — ban list & premium credits (monthly credit periods) via `bun:sqlite`
- **Owner tools** — ban/premium/config/prefix management, shell exec
- **Protocol tools** — `.rawmsg` / `.runraw` inspect and replay multi-message constructs (live photo, HD pair, album), plus `.rstc` sticker annotations and the beta `.tema` group theme
- **Login** — QR or 8-character pairing code, reconnect with exponential backoff

## Quick Start

```bash
bun install
cp config_example.json config.json   # set owner/bot numbers
bun start
```

Runtime requirements: [Bun](https://bun.sh) ≥ 1.1. Node is not supported (the bot uses `bun:sqlite` and Bun transpiler features).

## Login Methods

| `loginMethod` | Behavior |
|---|---|
| `qr` (default) | Scan the QR printed in the terminal |
| `pairs` | Request an 8-character pairing code (custom code via `pairscode`) |

Sessions persist in `.auth/state.sqlite`. Delete that folder to re-pair.

### Passkey accounts

Some numbers force a WebAuthn passkey instead of a QR. The bot starts a local bridge on port `46405`, prints a `https://web.whatsapp.com/?drx-passkey=…` link, and waits. Open that link in a browser with the shared `Development/session-helper` extension loaded. Works for both `qr` and `pairs`.

Behind NAT, set `passkeyHosts` to the public address (e.g. `["203.0.113.10"]`) so the link carries a reachable address.

### Device class and view-once

`pairClient` selects the identity used at link time: `web` (default), `android`, or `smb_android`. View-once media is only delivered to phone-class companions; a `web` session gets an empty envelope. WhatsApp Business accounts reject `android` with *"You can only link to another WhatsApp Business app"* — that is an account policy limit, not a bot bug.

### Session compatibility

`.auth/state.sqlite` is Zapo's own schema. It cannot read the whatsmeow database used by Drx-Bot / SAZA-Bot-Go (`db/session/template-session.db`), so Zapo needs its own login.

## Commands

| Command | Category | Description |
|---|---|---|
| `.menu` / `.help [command]` | info | Command list, or one command in detail |
| `.profile` | info | Premium status and credits |
| `.ping` | utility | Latency |
| `.s` / `.toimg` / `.togif` / `.tovid` | sticker | Image/video/GIF ↔ sticker conversions (Lottie and sound stickers included) |
| `.rstc [nomor\|all]` | utility | React to a message with a saved sticker (sticker annotation) |
| `.rstc --set` / `add` / `--reset` | utility | Owner: build, extend or clear the sticker set |
| `.rvo` / `.reveal` / `.resend` | owner | Re-send quoted media, including view-once (needs a phone-class session) |
| `.tema <warna\|#hex>` / `bubble` / `reset` | group | Beta: change a group's wallpaper and bubble scheme (group admin) |
| `.rawmsg` | owner | Dump the raw payload of a replied message plus its associated children |
| `.runraw [nomor]` | owner | Re-send a `.rawmsg` dump, bundle included (live photo, HD, album) |

### Message inspection and replay

A live photo is an image plus an associated video message, an HD upload is an SD
parent plus an HD child, and an album is a container plus one message per item.
A plain JSON dump loses half of that, so the bot indexes every associated child
it receives and persists the index in `db/media/associated.db`:

```
.rawmsg          → JSON dump (root + children + annotations)
.runraw          → replay the whole bundle, rewriting parent IDs
.runraw 2        → replay only the second payload
```

See [docs/eng/message-inspection.md](docs/eng/message-inspection.md) for the
association table, storage layout and known limits, or
[docs/id/message-inspection.md](docs/id/message-inspection.md) for Indonesian.

## Documentation

- [docs/eng/creating-plugins.md](docs/eng/creating-plugins.md) — plugin API, runtime guards, calls, AI Rich
- [docs/eng/message-inspection.md](docs/eng/message-inspection.md) — raw payload inspection, `.rstc`, `.tema`
- [docs/id/creating-plugins.md](docs/id/creating-plugins.md) — versi Bahasa Indonesia
- [docs/id/message-inspection.md](docs/id/message-inspection.md) — inspeksi payload mentah

## Sibling Templates

- [SAZA-Bot-JS](../SAZA-Bot-JS) — JavaScript + Baileys
- [SAZA-Bot-Go](../SAZA-Bot-Go) — Go + Whatsmeow

## License

MIT
