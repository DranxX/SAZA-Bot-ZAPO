// Passkey ("Shortcake") bridge.
//
// WhatsApp can force a WebAuthn assertion while linking. The assertion can only
// be produced on https://web.whatsapp.com, so this module runs a tiny loopback
// HTTP server that the browser extension talks to. The bot prints one link;
// the extension signs the challenge and posts the assertion back.
//
// Protocol is identical to Drx-Bot/SAZA-Bot-Go, so the same session-helper
// extension works for every bot.
import { networkInterfaces } from 'node:os';

export interface PasskeyAssertion {
  credentialId: Uint8Array;
  webauthnAssertion: Uint8Array;
}

type Stage = 'challenge' | 'awaiting' | 'confirmed' | 'error';

interface Ceremony {
  stage: Stage;
  publicKey?: unknown;
  error?: string;
  createdAt: number;
  resolve?: (value: PasskeyAssertion) => void;
  reject?: (err: Error) => void;
}

const DEFAULT_PORT = 46405;
const TIMEOUT_MS = 5 * 60 * 1000;

function b64urlEncode(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

function b64urlDecode(value: string): Uint8Array {
  return new Uint8Array(Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64'));
}

function randomToken(): string {
  const raw = new Uint8Array(32);
  crypto.getRandomValues(raw);
  return Buffer.from(raw).toString('hex');
}

function localIPv4(): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const list of Object.values(networkInterfaces())) {
    for (const item of list || []) {
      if (item.family !== 'IPv4' || item.internal) continue;
      if (seen.has(item.address)) continue;
      seen.add(item.address);
      out.push(item.address);
    }
  }
  return out;
}

export interface PasskeyBridge {
  signAssertion: (requestOptions: Uint8Array) => Promise<PasskeyAssertion>;
  markPaired: () => void;
  markError: (message: string) => void;
  /** Most recent pairing link, for diagnostics and tests. */
  lastLink: () => string | null;
  close: () => void;
}

export function createPasskeyBridge(opts: { hosts?: string[]; port?: number } = {}): PasskeyBridge {
  const ceremonies = new Map<string, Ceremony>();
  let server: ReturnType<typeof Bun.serve> | null = null;
  let currentToken: string | null = null;
  let lastLink: string | null = null;

  function bases(): string[] {
    const port = server?.port ?? opts.port ?? DEFAULT_PORT;
    const seen = new Set<string>();
    const out: string[] = [];
    const add = (host: string) => {
      const trimmed = String(host || '').trim();
      if (!trimmed || seen.has(trimmed)) return;
      seen.add(trimmed);
      out.push(`http://${trimmed}:${port}`);
    };
    for (const host of opts.hosts || []) add(host);
    for (const host of localIPv4().slice(0, 4)) add(host);
    add('localhost');
    add('127.0.0.1');
    return out;
  }

  function json(data: unknown, status = 200): Response {
    return new Response(JSON.stringify(data), {
      status,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': 'https://web.whatsapp.com',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    });
  }

  function html(body: string): Response {
    return new Response(body, {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  async function handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': 'https://web.whatsapp.com',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      });
    }
    if (url.pathname === '/passkey-health') {
      return html(
        '<!doctype html><meta charset="utf-8">' +
        '<body style="font:16px system-ui;padding:40px;background:#111b21;color:#e9edef">' +
        '<h2 style="color:#00a884">Saza passkey bridge is reachable</h2>' +
        '<p>This port answers. If the WhatsApp Web panel still shows nothing, the ' +
        'helper extension is not loaded — open <code>chrome://extensions</code>, ' +
        'enable Developer mode, and Load unpacked the ' +
        '<code>Development/session-helper/</code> folder.</p></body>',
      );
    }
    const match = url.pathname.match(/^\/passkey-ceremony\/([a-f0-9]+)(?:\/(response|confirm))?$/);
    if (!match) return json({ error: 'not found' }, 404);
    const token = match[1];
    const action = match[2];
    const ceremony = ceremonies.get(token);
    if (!ceremony) return json({ error: 'ceremony not found or expired' }, 404);

    if (req.method === 'GET' && !action) {
      return json({
        stage: ceremony.stage,
        publicKey: ceremony.stage === 'challenge' ? ceremony.publicKey : undefined,
        error: ceremony.error,
      });
    }
    if (req.method === 'POST' && action === 'response') {
      if (ceremony.stage !== 'challenge') return json({ error: 'wrong stage' }, 409);
      let payload: any;
      try {
        payload = await req.json();
      } catch {
        return json({ error: 'invalid assertion' }, 400);
      }
      if (!payload?.rawId || !payload?.response?.signature || !payload?.response?.clientDataJSON) {
        return json({ error: 'incomplete assertion' }, 400);
      }
      ceremony.stage = 'awaiting';
      ceremony.resolve?.({
        credentialId: b64urlDecode(payload.rawId),
        // whatsmeow sends the JSON-encoded WebAuthnResponse in webauthn_assertion.
        webauthnAssertion: new TextEncoder().encode(JSON.stringify(payload)),
      });
      return json({ ok: true });
    }
    if (req.method === 'POST' && action === 'confirm') {
      ceremony.stage = 'confirmed';
      return json({ ok: true });
    }
    return json({ error: 'not found' }, 404);
  }

  function ensureServer(): void {
    if (server) return;
    const envPort = process.env.DRX_PASSKEY_PORT ? Number(process.env.DRX_PASSKEY_PORT) : undefined;
    const wanted = envPort ?? opts.port ?? DEFAULT_PORT;
    try {
      server = Bun.serve({ port: wanted, hostname: '0.0.0.0', fetch: handle });
    } catch {
      server = Bun.serve({ port: 0, hostname: '0.0.0.0', fetch: handle });
    }
  }

  function printInstructions(token: string): void {
    const list = bases();
    console.log('');
    console.log('╭──────────────────────────────────────────────────────────────────╮');
    console.log('│  PASSKEY REQUIRED — this account cannot link with a QR code only  │');
    console.log('╰──────────────────────────────────────────────────────────────────╯');
    console.log('1. Check the bridge is reachable from the browser:');
    for (const base of list) console.log(`     ${base}/passkey-health`);
    console.log('   A green \'reachable\' page means that address works.');
    console.log('   If the bot runs on a VM, use the VM address above — localhost on');
    console.log('   this PC points to the PC itself, not to the VM.');
    console.log('');
    console.log('2. Then open this pairing link:');
    const payload = Buffer.from(JSON.stringify({ bases: list, token })).toString('base64url');
    lastLink = `https://web.whatsapp.com/?drx-passkey=${payload}`;
    console.log(`     ${lastLink}`);
    console.log('');
    console.log('   Requires the helper extension: chrome://extensions → Developer mode');
    console.log('   → Load unpacked → Development/session-helper/ (shared by all bots).');
    console.log('Waiting for the browser...');
  }

  async function signAssertion(requestOptions: Uint8Array): Promise<PasskeyAssertion> {
    ensureServer();
    let publicKey: unknown;
    try {
      publicKey = JSON.parse(new TextDecoder().decode(requestOptions));
    } catch {
      publicKey = requestOptions;
    }
    const token = randomToken();
    currentToken = token;

    const result = new Promise<PasskeyAssertion>((resolve, reject) => {
      const timer = setTimeout(() => {
        ceremonies.set(token, { ...(ceremonies.get(token) as Ceremony), stage: 'error', error: 'passkey ceremony timed out' });
        reject(new Error('passkey ceremony timed out'));
      }, TIMEOUT_MS);
      ceremonies.set(token, {
        stage: 'challenge',
        publicKey,
        createdAt: Date.now(),
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (err) => { clearTimeout(timer); reject(err); },
      });
    });

    printInstructions(token);
    return result;
  }

  function markPaired(): void {
    if (currentToken) {
      const ceremony = ceremonies.get(currentToken);
      if (ceremony) ceremony.stage = 'confirmed';
    }
  }

  function markError(message: string): void {
    if (!currentToken) return;
    const ceremony = ceremonies.get(currentToken);
    if (!ceremony) return;
    ceremony.stage = 'error';
    ceremony.error = message;
    ceremony.reject?.(new Error(message));
  }

  return {
    signAssertion,
    markPaired,
    markError,
    lastLink: () => lastLink,
    close: () => { server?.stop(true); server = null; },
  };
}
