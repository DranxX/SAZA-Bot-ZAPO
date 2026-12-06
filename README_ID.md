# SAZA-Bot-TS-Zapo

Template bot WhatsApp dengan plugin system, AI Rich Response, runtime guards, dan dukungan panggilan VoIP — **full TypeScript di Bun, ditenagai [zapo](https://zapo.to)**.

## Fitur

- **Plugin system** — taruh file `.ts` di `plugins/`, hot-reload dengan syntax pre-check dan debounce
- **Runtime guards** — anti-spam per contact (sliding window), command gate tier-aware (free = antre, premium = paralel), single-flight + TTL cache
- **AI Rich Response** — pesan rich gaya Meta AI (markdown, code highlight, tabel, latex, suggestion) via raw protobuf
- **VoIP calls** — `@zapo-js/voip` dengan policy configurable (auto-reject / ignore + notifikasi owner)
- **SQLite stores** — daftar ban & kredit premium (periode bulanan) via `bun:sqlite`
- **Owner tools** — ban/premium/config/prefix management, shell exec
- **Alat protokol** — `.rawmsg` / `.runraw` untuk inspeksi dan replay pesan multi-bagian (live photo, HD, album), plus `.rstc` sticker annotation dan `.tema` (beta) tema grup
- **Login** — QR atau pairing code 8 karakter, reconnect dengan exponential backoff

## Mulai Cepat

```bash
bun install
cp config_example.json config.json   # isi nomor owner/bot
bun start
```

Kebutuhan runtime: [Bun](https://bun.sh) ≥ 1.1. Node tidak didukung (bot memakai `bun:sqlite` dan fitur transpiler Bun).

## Metode Login

| `loginMethod` | Perilaku |
|---|---|
| `qr` (default) | Scan QR di terminal |
| `pairs` | Minta pairing code 8 karakter (custom via `pairscode`) |

Session tersimpan di `.auth/state.sqlite`. Hapus folder itu untuk pairing ulang.

## Command

| Command | Kategori | Keterangan |
|---|---|---|
| `.menu` / `.help [command]` | info | Daftar command, atau detail satu command |
| `.profile` | info | Status premium dan kredit |
| `.ping` | utility | Latency |
| `.s` / `.toimg` / `.togif` / `.tovid` | sticker | Konversi gambar/video/GIF ↔ sticker (termasuk Lottie dan sound sticker) |
| `.rstc [nomor\|all]` | utility | React pesan pakai sticker tersimpan (sticker annotation) |
| `.rstc --set` / `add` / `--reset` | utility | Owner: menyusun, menambah, atau menghapus set sticker |
| `.rvo` / `.reveal` / `.resend` | owner | Kirim ulang media yang di-reply, termasuk view-once (butuh session kelas phone) |
| `.tema <warna\|#hex>` / `bubble` / `reset` | group | Beta: ubah wallpaper dan skema bubble grup (admin grup) |
| `.rawmsg` | owner | Dump payload mentah pesan yang di-reply beserta pasangannya |
| `.runraw [nomor]` | owner | Kirim ulang hasil `.rawmsg`, termasuk bundle (live photo, HD, album) |

### Inspeksi dan replay pesan

Live photo itu satu image plus satu video berasosiasi, upload HD itu parent SD
plus anak HD, dan album itu container plus satu pesan per item. Dump JSON biasa
kehilangan separuh informasinya, jadi bot meng-index setiap anak berasosiasi yang
masuk dan menyimpannya di `db/media/associated.db`:

```
.rawmsg          → dump JSON (root + anak + annotation)
.runraw          → kirim ulang seluruh bundle, ID parent ditulis ulang
.runraw 2        → kirim payload kedua saja
```

Detail tabel association, layout penyimpanan, dan batasannya ada di
[docs/id/message-inspection.md](docs/id/message-inspection.md).

## Dokumentasi

- [docs/id/creating-plugins.md](docs/id/creating-plugins.md) — API plugin, runtime guards, calls, AI Rich
- [docs/id/message-inspection.md](docs/id/message-inspection.md) — inspeksi payload mentah, `.rstc`, `.tema`
- [docs/eng/creating-plugins.md](docs/eng/creating-plugins.md) — English version
- [docs/eng/message-inspection.md](docs/eng/message-inspection.md) — English version

## Template Sejenis

- [SAZA-Bot-JS](../SAZA-Bot-JS) — JavaScript + Baileys
- [SAZA-Bot-Go](../SAZA-Bot-Go) — Go + Whatsmeow

## Lisensi

MIT
