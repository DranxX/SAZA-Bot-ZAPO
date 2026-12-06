<p align="center">
  <img src="https://files.catbox.moe/l09mf0.png" width="120" alt="SazaBot" />
</p>
<h1 align="center">Saza-Bot Whatsapp</h1>
<p align="center">
  Bot WhatsApp bertenaga <strong><a href="https://zapo.to">zapo</a></strong> — TypeScript penuh di Bun, plugin JS dan TS auto-load.
  <br/>Taruh file <code>.ts</code> di <code>plugins/</code> → langsung hot-reload. Tanpa rebuild, tanpa restart.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/ts-full--typescript-blue" alt="Full TypeScript" />
  <img src="https://img.shields.io/badge/bun-required-orange" alt="Bun" />
  <img src="https://img.shields.io/badge/zapo-powered-25D366" alt="zapo" />
  <img src="https://img.shields.io/badge/session-SQLite-green" alt="SQLite session" />
  <img src="https://img.shields.io/badge/license-MIT-lightgrey" alt="MIT" />
</p>

---

[`English version`](README.md)

## ⚡ Apa itu Saza?

**SAZA (Smart Assistant with Zero-delay Answer)** adalah template bot WhatsApp ringan dengan arsitektur _koneksi persisten_ dan _caching berlapis_. Metadata grup, resolusi identitas LID ↔ nomor telepon, lookup plugin, dan guard single-flight disimpan di memori — jadi balasan pertama sudah cepat, dan balasan berikutnya nyaris tanpa jeda.

Build ini terhubung ke WhatsApp lewat [**zapo**](https://zapo.to), implementasi WhatsApp Web berbasis TypeScript dengan event bertipe dan layer media/session yang rapi. Semuanya TypeScript biasa di Bun — tanpa bundler, tanpa langkah transpile, tanpa `tsx`.

<table align="center">
  <tr>
    <td align="center">
      <img src="assets/ping.jpeg" width="200" alt="SazaBot ping — kecepatan balasan">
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

## 📦 Instalasi

### Kebutuhan

- **[Bun](https://bun.sh) 1.1+** — wajib, bukan opsional
- **git** (untuk clone)
- **ffmpeg + ffprobe** di `PATH` untuk command sticker (`.s`, `.toimg`, `.togif`, `.tovid`)

> Node.js **tidak didukung**. Bot memakai `bun:sqlite`, `Bun.Transpiler` untuk syntax pre-check plugin, dan `Bun.serve` untuk bridge passkey.

>
> **Belum yakin runtime-nya?** `npm run preflight` (JS murni, jalan di Node juga) mencetak `✔ Bun 1.4.4` atau alasan persisnya bot nggak bisa start di sini, plus dua template yang memang jalan di panel Node-only.
>
> **Termux / Android:** Bun belum punya build Android, jadi template ini belum bisa jalan di sana. Kalau butuh di HP, pakai **[SAZA-Bot-Go](../SAZA-Bot-Go)** (binary statis, `CGO_ENABLED=0`) atau **[SAZA-Bot-Baileys](../SAZA-Bot-Baileys)** (Node, dengan fallback SQLite WASM dan fallback gambar ffmpeg).

```bash
git clone <repo-url> sazabot
cd sazabot
bun install
cp config_example.json config.json   # isi nomor owner + bot
bun start
```

Scan QR yang tercetak di terminal, atau set `loginMethod` ke `pairs` untuk kode 8 karakter. Session tersimpan di `.auth/state.sqlite` — hapus folder itu untuk pairing ulang.

| Script | Kegunaan |
|---|---|
| `bun start` | Jalankan bot |
| `bun run start:dev` | Jalankan dengan `--watch` (restart saat source berubah) |
| `bun run check` | Cek bundle — gagal kalau ada import atau sintaks bermasalah |
| `bun run typecheck` | `tsc --noEmit` |
| `bun test` | Unit test (guards, bundle, sticker set, tema) |

### Dokumentasi

| Dokumen | Deskripsi |
|---|---|
| [`docs/id/creating-plugins.md`](docs/id/creating-plugins.md) | Panduan plugin — objek plugin, referensi `ctx`, kirim pesan, runtime guards, calls, AI Rich, hot-reload |
| [`docs/id/message-inspection.md`](docs/id/message-inspection.md) | Inspeksi dan replay payload mentah — `.rawmsg`, `.runraw`, annotation `.rstc`, tema grup `.tema`, gate view-once `.rvo` |
| [`docs/eng/creating-plugins.md`](docs/eng/creating-plugins.md) | English plugin guide |
| [`docs/eng/message-inspection.md`](docs/eng/message-inspection.md) | English protocol guide |

---

## 📋 Konfigurasi — `config.json`

Copy `config_example.json` lalu edit. Nomor telepon hanya digit — tanpa `+`, tanpa spasi.

| Field | Tipe | Wajib | Keterangan |
|-------|------|-------|------------|
| `name` | string | Tidak | Nama bot di menu dan banner |
| `owner` | string | **Ya** | Nomor kamu — membuka semua command owner (mis. `6289876543210`) |
| `bot` | string | Untuk pairing | Nomor bot. Dipakai untuk pairing code dan deteksi owner |
| `prefix` | string | Tidak | Prefix command, default `.` |
| `status` | string | Tidak | `public` (default), `ponly` (chat pribadi), `gonly` (grup), `self` (owner + bot) |
| `loginMethod` | string | Tidak | `qr` (default) atau `pairs` |
| `pairscode` | string | Tidak | Kode pairing custom 8 karakter, hanya untuk `loginMethod: pairs` |
| `pairClient` | string | Tidak | Kelas session yang dikunci saat linking: `web` (default), `android`, `smb_android`. Lihat [View-once](#view-once-rvo) |
| `passkeyHosts` | string[] | Tidak | Hostname/alamat tambahan untuk ceremony passkey (VM di belakang NAT) |

### Anti-spam (`antispam`)

| Field | Default | Keterangan |
|---|---|---|
| `enabled` | `true` | Hitung command ber-prefix per kontak |
| `windowMs` | `30000` | Panjang sliding window |
| `maxWarn` | `4` | Command dalam window sebelum peringatan |
| `maxBan` | `5` | Command dalam window sebelum ban sementara |
| `banMs` | `300000` | Durasi ban sementara (5 menit) |
| `exemptOwner` | `true` | Owner tidak dihitung |
| `exemptPremium` | `false` | User premium tetap dihitung |

### Command gate (`commandGate`)

| Field | Default | Keterangan |
|---|---|---|
| `enabled` | `true` | Satu command jalan per kontak untuk tier free |
| `maxConcurrentFree` | `1` | Konkurensi tier free |
| `freeMode` | `queue` | `queue` menunggu, `reject` menjawab `EBUSY` |
| `maxQueue` | `3` | Kedalaman antrean per kontak |
| `queueTimeoutMs` | `30000` | Lama command di antrean |

Command owner dan premium berjalan paralel dan melewati antrean.

### Calls (`calls`)

| Field | Default | Keterangan |
|---|---|---|
| `mode` | `reject` | `reject` menolak panggilan, `ignore` dibiarkan berdering |
| `notifyOwner` | `true` | Kabari owner siapa yang menelepon |

> `autoread` dan `markdown` diterima supaya cocok dengan template JS; build ini tidak mengirim read receipt sendiri dan tidak mengubah teks.

---

### Metode Login

**QR code** (default):

```
[boot] scan QR di bawah:
▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄
█ ▄▄▄▄▄ █ ▀▀▄ ██▄██ ▄▄▄▄▄ █
█ █   █ ███ ▄▄ ▄  █ █   █ █
█ █▄▄▄█ █ ▄▄ █▄▄███ █▄▄▄█ █
...
```

WhatsApp → Setelan → Perangkat Tertaut → Tautkan Perangkat → scan.

**Pairing code:**

```json
{ "loginMethod": "pairs", "bot": "6281234567890", "pairscode": "SAZA-VTS1" }
```

```
[boot] kode pairing: SAZA-VTS1
```

Masukkan di WhatsApp → Perangkat Tertaut → Tautkan dengan nomor telepon.

### Akun passkey

Sebagian nomor mewajibkan passkey WebAuthn, bukan QR. Bot menyalakan bridge lokal di port `46405`, mencetak link `https://web.whatsapp.com/?drx-passkey=…`, lalu menunggu. Buka link itu di browser yang sudah memasang extension [Session-Helper](https://github.com/DranxX/Session-Helper). Berlaku untuk `qr` maupun `pairs`.

Kalau bot jalan di VM di belakang NAT, isi `passkeyHosts` dengan alamat yang bisa dijangkau browser (mis. `["203.0.113.10"]`) supaya link memuat host yang benar. Port tersebut harus terbuka dari browser.

### View-once (RVO)

`pairClient` menentukan identitas yang dipakai saat linking: `web` (default), `android`, atau `smb_android`. WhatsApp hanya mengirim media view-once ke companion berkelas phone, jadi session `web` hanya menerima envelope kosong dan `.rvo` disembunyikan.

Kelas session dikunci saat companion tertaut — mengubah `pairClient` setelahnya tidak berefek sampai `.auth/` dihapus dan pairing diulang. Akun WhatsApp Business menolak `android` dengan *"Anda hanya bisa menautkan ke aplikasi WhatsApp Business yang lain"*; itu batas kebijakan akun, bukan bug bot. `smb_android` adalah kelas phone yang kompatibel dengan Business.

### Kompatibilitas session

`.auth/state.sqlite` memakai skema zapo sendiri. File ini tidak bisa dibaca bot whatsmeow (**Drx-Bot / SAZA-Bot-Go**, `db/session/template-session.db`) maupun Baileys (`db/session/session.db`), jadi template ini selalu perlu login sendiri.

---

## 📋 Command

| Command | Kategori | Keterangan |
|---------|----------|------------|
| `.ping` / `.stats` / `.status` | utility | Latency, CPU, RAM, platform, uptime |
| `.menu` / `.help [command]` | info | Daftar command per kategori, atau detail satu command |
| `.profile` | info | Status premium + kredit kamu |
| `.msgbuild` / `.airich` | info | Demo builder AI Rich / interactive message |
| `.hello` / `.hi` | info | Plugin TypeScript minimal |
| `$ <command>` | owner | Jalankan shell command (timeout 30 detik) |
| `.set <public\|ponly\|gonly\|self>` | owner | Ubah mode status |
| `.set self -gc [on\|off]` | owner | Mode self per grup — grup ini hanya melayani owner |
| `.setp <prefix>` / `.setprefix` | owner | Ubah dan simpan prefix |
| `.ban` / `.unban` / `.listban` | owner | Manajemen ban (durasi `s`, `m`, `h`, `d`, default permanen) |
| `.addprem` / `.delprem` / `.listprem` | owner | Akses premium dengan kredit bulanan |
| `.addcredit` / `.decredit` / `.setcredit` | owner | Sesuaikan saldo kredit user premium |
| `.s` / `.toimg` / `.togif` / `.tovid` | sticker | Konversi gambar/video/GIF ↔ sticker (termasuk Lottie dan sound sticker) |
| `.rstc [nomor\|all]` | utility | React pesan pakai sticker tersimpan (sticker annotation) |
| `.rstc --set` / `add` / `--reset` | utility | Owner: menyusun, menambah, atau menghapus set sticker |
| `.rvo` / `.reveal` / `.resend` | owner | Kirim ulang media yang di-reply, termasuk view-once (butuh session kelas phone) |
| `.tema <warna\|#hex>` / `bubble` / `reset` | group | Beta: ubah wallpaper dan skema bubble grup (admin grup) |
| `.rawmsg` | owner | Dump payload mentah pesan yang di-reply beserta pasangannya |
| `.runraw [nomor]` | owner | Kirim ulang hasil `.rawmsg`, termasuk bundle (live photo, HD, album) |
| `.dbcheck` / `.dbstatus` | owner | Kesehatan database: ukuran, tabel, baris, journal mode, integrity check |

Target bisa diberikan dengan reply pesan, mention `@user`, atau menulis nomornya langsung; di chat pribadi lawan chat jadi target default. `<prefix>help <command>` menampilkan cara pakai lengkap satu command.

### Inspeksi dan replay pesan

Live photo itu satu image plus satu video berasosiasi, upload HD itu parent SD plus anak HD, dan album itu container plus satu pesan per item. Dump JSON biasa kehilangan separuh informasinya, jadi bot meng-index setiap anak berasosiasi yang masuk dan menyimpannya di `db/media/associated.db`:

```
.rawmsg          → dump JSON (root + anak + annotation)
.runraw          → kirim ulang seluruh bundle, ID parent ditulis ulang
.runraw 2        → kirim payload kedua saja
```

Detail tabel association, layout penyimpanan, dan batasannya ada di [`docs/id/message-inspection.md`](docs/id/message-inspection.md).

---

### Format Log

```
[boot] connected
[plugin] tema.ts → tema
[cmd] ping 6289876543210 (dm)
[msg] halo semua | William
[RSTC] done 1/1 chat=… parent=…
```

Baris `[cmd]` menyebut command, sender hasil resolve, dan tipe chat. Pesan sticker, reaction, dan protocol dicatat lalu dibuang sebelum pipeline command. Jalankan dengan `--debug` untuk jalur verbose (`[msg]`, drop dedup, keputusan guard).

### Sistem ban

SQLite (`db/banned/banned.db`) dengan multi-alias — nomor, LID, dan JID berbagi satu record, jadi user tidak bisa menghindari ban dengan ganti identitas. Ban kedaluwarsa dibersihkan saat dibaca.

```text
.ban @user 1h     → ban satu jam
.ban @user 7d     → ban tujuh hari
.ban @user        → ban permanen
.unban @user      → hapus ban
.listban          → tampilkan semua ban aktif
```

### Sistem premium

SQLite (`db/premium/premium.db`). User premium mendapat **10 kredit per bulan kalender**, di-reset lazy saat record pertama kali disentuh di periode baru — tanpa cron, tanpa job terjadwal.

```text
.addprem @user 30d   → premium 30 hari
.addprem @user       → premium permanen
.listprem            → user premium, expiry, dan kredit
.addcredit @user 5   → tambah kredit
```

### Session dan reconnect

- Session, key Signal, dan app state ada di `.auth/state.sqlite`.
- Reconnect memakai exponential backoff (1s → 2s → … → 30s, 10 percobaan) dan di-debounce supaya koneksi yang flapping tidak memulai dua loop.
- Saat logout bot berhenti dan meminta login baru; hapus `.auth/` untuk ganti akun.

---

## 💾 Penyimpanan

```text
db/
├── banned/banned.db             # Ban (alias nomor + LID + JID)
├── premium/premium.db           # User premium, kredit, periode
├── media/associated.db          # Anak berasosiasi (live photo, HD, album)
├── sticker/react-stickers.json  # Sticker react owner (hanya descriptor)
└── self/self-groups.json        # Mode self per grup

.auth/state.sqlite               # Session WhatsApp (jangan dibagikan)
```

Tidak ada byte media yang disimpan — hanya proto dan descriptor.

---

## 🏗 Arsitektur

```text
start()
  ├── createStore()             → provider SQLite auth/signal/appstate/messages
  ├── new WaClient()            → client zapo, plugin VoIP opsional, bridge passkey
  ├── loadAllPlugins()          → scan plugins/*.ts + plugins/*.js
  ├── watchPlugins()            → hot-reload chokidar (add/change/unlink)
  └── client.on('message')
        ├── dedup berdasarkan chat + id pesan
        ├── simpan payload saat pesan tiba (media cache)
        ├── index anak berasosiasi + sticker annotation
        ├── tangkap sticker saat `.rstc --set` di-arm
        └── msgHandler()
              ├── metadata grup (single-flight, TTL 5 menit)
              ├── resolusi sender (LID → nomor, JID alternatif)
              ├── flag owner / admin
              ├── filter status (public / ponly / gonly / self)
              ├── cek ban, gate self-group
              ├── parse prefix (`$ ` untuk owner)
              ├── lookup plugin → gate hidden
              ├── anti-spam → command gate (free antre, premium paralel)
              └── plugin.handler(message, ctx)
```

---

## 📁 Struktur Direktori

```text
sazabot/
├── src/
│   ├── index.ts                # Entry point — client, login, reconnect, loop pesan
│   ├── handler.ts              # Pipeline — guards, flag admin, dispatch
│   └── lib/
│       ├── config.ts           # Loader config + singleton live + save
│       ├── messages.ts         # Wrapper event → BotMessage, identitas sender
│       ├── pluginLoader.ts     # Scanner JS/TS, syntax pre-check, hot-reload
│       ├── messageBuilder.ts   # Builder AI Rich / interactive message
│       ├── mediaTools.ts       # Konversi ffmpeg (sticker, gif, audio)
│       ├── stickerOps.ts       # Implementasi command sticker (convert, sound sticker)
│       ├── stickerProto.ts     # Field 26 sound sticker + envelope annotation
│       ├── reactSticker.ts     # Set sticker react owner
│       ├── rstcFlow.ts         # Alur tangkap `.rstc --set`
│       ├── associatedCache.ts  # Index anak berasosiasi (SQLite)
│       ├── rawBundle.ts        # Perakitan + enrichment bundle
│       ├── rawDump.ts          # Cache dump `.rawmsg`
│       ├── rawJson.ts          # Parse / render payload JSON
│       ├── chatTheme.ts        # Payload tema grup + upload wallpaper
│       ├── mediaCache.ts       # Snapshot payload saat pesan tiba
│       ├── banStore.ts         # Ban (SQLite)
│       ├── premiumStore.ts     # Premium + kredit (SQLite)
│       ├── antispam.ts         # Anti-spam sliding window
│       ├── commandGate.ts      # Antrean free / paralel premium
│       ├── singleflight.ts     # Cache TTL + coalescing request
│       ├── passkey.ts          # Bridge WebAuthn untuk akun passkey
│       ├── clientmode.ts       # Kelas session (web / android / smb_android)
│       ├── calls.ts            # Policy VoIP
│       ├── selfGroup.ts        # Mode self per grup
│       └── logger.ts           # Log `[tag]` berwarna + --debug
├── plugins/                    # Satu file = satu command (auto-load)
├── docs/{eng,id}/              # Panduan plugin, panduan protokol
├── test/                       # Suite bun:test
├── config_example.json
└── package.json
```

---

## ⚠️ Catatan Kompatibilitas

- **Hanya Bun.** `bun:sqlite`, `Bun.Transpiler`, dan `Bun.serve` dipakai langsung.
- **Session tidak portabel.** `.auth/state.sqlite` milik zapo, tidak bisa dibaca bot Baileys maupun whatsmeow — dan sebaliknya.
- **`pairClient` tidak bisa diubah setelah linking** — hapus `.auth/` lalu pairing ulang.
- **View-once butuh session kelas phone.** Di `web`, `.rvo` disembunyikan dan menjawab dengan alasannya, bukan pura-pura jalan.
- **`.tema` masih beta.** Payload `CHAT_THEME_SETTING`-nya sama dengan yang dikirim client resmi dan wallpaper di-upload ke `mms/chat-wallpaper-image`; hanya client resmi yang terbukti bisa merender.
- **Command sticker butuh ffmpeg/ffprobe.** Tanpa itu command menjawab error binary yang hilang, bukan gagal diam-diam.
- **Template sejenis.** [SAZA-Bot-Go](../SAZA-Bot-Go) (whatsmeow) dan [SAZA-Bot-Baileys](../SAZA-Bot-Baileys) membawa set command yang sama di library berbeda; Drx-Bot menyimpan fitur privatnya.

---

## 📄 Lisensi

MIT — bebas untuk personal dan komersial. Base dibuat oleh **[@DranxX](https://github.com/DranXX)**.

Powered by [zapo](https://zapo.to) · SQLite via `bun:sqlite` · TypeScript di [Bun](https://bun.sh)
