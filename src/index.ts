// By DranxX Creative
/**
 * Entrypoint — store/session setup, zapo client wiring, login (QR or pairing
 * code), reconnect loop with exponential backoff, plugin hot-reload, guards and
 * VoIP call policy.
 */
import { WaClient, createPinoLogger, createStore } from 'zapo-js';
import { createSqliteStore } from '@zapo-js/store-sqlite';
import qrcode from 'qrcode-terminal';
import config from './lib/config.ts';
import { loadAllPlugins, watchPlugins } from './lib/pluginLoader.ts';
import { setupCallHandlers, loadVoipPlugin } from './lib/calls.ts';
import { inject as injectBuilders } from './lib/messageBuilder.ts';
import { msgHandler } from './handler.ts';
import { seen as seenMessage } from './lib/msgdedup.ts';
import { remember as rememberMessage } from './lib/mediaCache.ts';
import { rememberAssociated, rememberAnnotation } from './lib/associatedCache.ts';
import { handleOwnerSticker } from './lib/rstcFlow.ts';
import { senderIdentity } from './lib/messages.ts';
import { debugf } from './lib/logger.ts';
import { setClientMode, setRvoEnabled, getClientMode, deviceIdentityOptions } from './lib/clientmode.ts';
import { createPasskeyBridge } from './lib/passkey.ts';

// This template is Bun-only (Bun.Transpiler, Bun.serve, bun:sqlite). Node cannot
// even link these imports, so the runtime check lives in scripts/preflight.mjs,
// a plain-JS file a Node-only panel can run: `node scripts/preflight.mjs`.
setClientMode(config.pairClient);
setRvoEnabled(config.rvoEnabled);
if (typeof config.rvoEnabled === 'boolean') {
  console.log(`[config] rvoEnabled override: ${config.rvoEnabled} (session class ${getClientMode()})`);
}

const MAX_QR_RETRIES = 10;
const MAX_RECONNECT_ATTEMPTS = 10;

const logger = await createPinoLogger({ level: 'info' });

const store = createStore({
  backends: {
    sqlite: createSqliteStore({ path: '.auth/state.sqlite', driver: 'auto' }),
  },
  providers: {
    auth: 'sqlite', signal: 'sqlite', preKey: 'sqlite', session: 'sqlite',
    identity: 'sqlite', senderKey: 'sqlite', appState: 'sqlite',
    privacyToken: 'sqlite', messages: 'sqlite', threads: 'sqlite', contacts: 'sqlite',
  },
});

const voip = await loadVoipPlugin();
// The bridge is lazy: it only binds a port when the server actually demands a
// passkey, so normal QR logins never open a listener.
const passkey = createPasskeyBridge({ hosts: config.passkeyHosts });
const client = new WaClient({
  store,
  sessionId: 'default',
  ...deviceIdentityOptions(),
  signPasskeyAssertion: passkey.signAssertion,
  ...(voip ? { plugins: [voip] } : {}),
} as any, logger);

let qrRetries = 0;
let reconnectAttempt = 0;
let pairingRequested = false;

function banner(): void {
  console.log('╭──────────────────────────────╮');
  console.log('│           Saza-Bot           │');
  console.log('│        DranxX Creative       │');
  console.log('│            zapo + TS         │');
  console.log('╰──────────────────────────────╯');
  console.log(`  login: ${config.loginMethod} | prefix: ${config.prefix}`);
}

function showQR(qr: string): void {
  qrRetries++;
  console.log('[boot] scan QR di bawah:');
  qrcode.generate(qr, { small: true }, (s: string) => console.log(s));
}

async function requestPairing(): Promise<void> {
  if (pairingRequested) return;
  pairingRequested = true;
  const phone = String(config.bot || config.owner || '').replace(/\D/g, '');
  if (!phone) {
    console.log('[boot] isi bot/owner di config.json dulu');
    return;
  }
  try {
    let custom = config.pairscode ? String(config.pairscode).replace(/[^A-Za-z0-9]/g, '') : undefined;
    if (custom && custom.length !== 8) {
      console.log('[boot] Warning: custom pairing code harus tepat 8 karakter');
      custom = undefined;
    }
    const code = await client.auth.requestPairingCode(phone, true, custom);
    console.log('[boot] kode pairing:', code.match(/.{1,4}/g)?.join('-') || code);
  } catch (e: any) {
    console.log('[boot] pairing gagal:', e.message);
    pairingRequested = false;
  }
}

async function reconnect(): Promise<void> {
  if (reconnectAttempt >= MAX_RECONNECT_ATTEMPTS) {
    console.error('[boot] reconnect attempts habis — keluar.');
    process.exit(1);
  }
  const delayMs = Math.min(30_000, 1000 * 2 ** reconnectAttempt);
  reconnectAttempt++;
  console.log(`[boot] reconnect dalam ${Math.round(delayMs / 1000)} dtk (attempt ${reconnectAttempt})`);
  await new Promise((r) => setTimeout(r, delayMs));
  try {
    await client.connect();
  } catch (err: any) {
    console.error('[boot] connect error:', err.message);
    void reconnect();
  }
}

async function start(): Promise<void> {
  banner();

  client.on('auth_qr', ({ qr }: any) => {
    if (qrRetries >= MAX_QR_RETRIES) { qrRetries = 0; pairingRequested = false; void client.disconnect(); return reconnect(); }
    if (config.loginMethod === 'pairs') void requestPairing();
    else showQR(qr);
  });

  client.on('auth_pairing_required', () => {
    if (config.loginMethod === 'pairs') void requestPairing();
  });

  client.on('auth_passkey_required', ({ hasSigner }: any) => {
    if (!hasSigner) {
      console.error('[boot] akun ini mewajibkan passkey, tapi signer tidak aktif.');
      console.error('[boot] jalankan dengan bun (Bun.serve dibutuhkan untuk bridge).');
    }
  });

  client.on('auth_paired', ({ credentials }: any) => {
    qrRetries = 0;
    pairingRequested = false;
    passkey.markPaired();
    console.log('[boot] paired as', credentials?.meJid);
  });

  client.on('connection', (event: any) => {
    if (event.status === 'open') {
      reconnectAttempt = 0;
      qrRetries = 0;
      pairingRequested = false;
      console.log('[boot] connected');
      return;
    }
    if (event.status === 'close') {
      if (event.isLogout) {
        console.error('[boot] logged out — hapus folder .auth untuk pairing ulang.');
        return;
      }
      void reconnect();
    }
  });

  client.on('message', async (event: any) => {
    try {
      if (event.key?.remoteJid === 'status@broadcast') return;
      if (seenMessage(event.key?.remoteJid + '\u0000' + event.key?.id)) { debugf('dedup: dropped repeat', event.key?.id); return; }

      // Snapshot the arrival payload before any filtering: quoted copies are
      // normalized by WhatsApp, so this is the only faithful source for
      // .rawmsg and for a quoted sticker's stripped audio descriptor.
      rememberMessage(event.key?.id, event.message);

      // Live photos, HD dual uploads and albums arrive as separate messages
      // that only point at a parent key; index them for .rawmsg/.runraw.
      rememberAssociated(event.key?.id, event.message);
      // Sticker annotations reference a parent message without being part of
      // it, so they get their own index.
      rememberAnnotation(event.message);

      // Stickers never reach the handler, so an owner sticker is captured here;
      // it doubles as the .rstc react sticker. Groups are included: only an
      // armed `.rstc --set` flow saves, so a casual group sticker is ignored.
      const rawType = Object.keys(event.message || {}).find(
        (k) => (k === 'conversation' || k.includes('Message')) && k !== 'senderKeyDistributionMessage',
      );
      if (rawType === 'stickerMessage' || rawType === 'audioStickerMessage') {
        // Same identity resolver the handler uses, so the `.rstc --set` key
        // matches the key armed by the command in LID-addressed chats too.
        const ownJid = client.getCredentials?.()?.meJid || '';
        const { sender, senderPhone } = senderIdentity(event, ownJid);
        const captureKey = senderPhone || String(sender || '').split('@')[0];
        const ownerDigits = String(config.owner || '').replace(/\D/g, '');
        const botDigits = String(config.bot || '').replace(/\D/g, '');
        if (event.key?.fromMe || captureKey === ownerDigits || captureKey === botDigits) {
          const saved = handleOwnerSticker(event.message, captureKey);
          if (saved.saved) console.log('[rstc] sticker saved, set size', saved.count);
        }
      }

      const age = Date.now() / 1000 - (event.timestampSeconds || 0);
      if (age > 60 && !event.key?.fromMe) return;
      await msgHandler(event, client);
    } catch (e: any) {
      console.error('[msg]', e.message);
    }
  });

  setupCallHandlers(client, config);
  injectBuilders(client);

  await loadAllPlugins();
  watchPlugins();
  await client.connect();

  process.on('SIGINT', async () => {
    console.log('\n[boot] shutting down...');
    try { await client.disconnect(); } catch {}
    process.exit(0);
  });
}

start().catch((err) => {
  console.error('[fatal]', err.message);
  process.exit(1);
});
