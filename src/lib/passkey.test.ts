import { describe, expect, test } from 'bun:test';
import { createPasskeyBridge } from './passkey.ts';

function decodeLink(link: string): { bases: string[]; token: string } {
  const raw = new URL(link).searchParams.get('drx-passkey');
  return JSON.parse(Buffer.from(raw as string, 'base64url').toString('utf8'));
}

describe('zapo passkey bridge', () => {
  test('serves health, exposes the challenge, and returns the assertion', async () => {
    const bridge = createPasskeyBridge({ port: 0 });
    const options = new TextEncoder().encode(JSON.stringify({
      challenge: 'challenge-value',
      rpId: 'whatsapp.com',
      userVerification: 'required',
    }));

    const pending = bridge.signAssertion(options);
    const link = bridge.lastLink();
    expect(link).toContain('https://web.whatsapp.com/?drx-passkey=');

    const parsed = decodeLink(link as string);
    expect(parsed.token.length).toBeGreaterThan(16);
    const base = parsed.bases.find((b) => b.includes('127.0.0.1')) || parsed.bases[0];

    const health = await fetch(base + '/passkey-health');
    expect(health.status).toBe(200);

    const state = await fetch(`${base}/passkey-ceremony/${parsed.token}`).then((r) => r.json());
    expect(state.stage).toBe('challenge');
    expect(state.publicKey.challenge).toBe('challenge-value');

    const assertion = {
      id: 'cred-1',
      rawId: 'Y3JlZC0x',
      type: 'public-key',
      response: {
        clientDataJSON: 'Y2xpZW50',
        authenticatorData: 'YXV0aA',
        signature: 'c2ln',
        userHandle: null,
      },
    };
    const posted = await fetch(`${base}/passkey-ceremony/${parsed.token}/response`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(assertion),
    });
    expect(posted.status).toBe(200);

    const result = await pending;
    expect(Buffer.from(result.credentialId).toString()).toBe('cred-1');
    const forwarded = JSON.parse(Buffer.from(result.webauthnAssertion).toString('utf8'));
    expect(forwarded.rawId).toBe(assertion.rawId);
    expect(forwarded.response.signature).toBe('c2ln');

    bridge.markPaired();
    const done = await fetch(`${base}/passkey-ceremony/${parsed.token}`).then((r) => r.json());
    expect(done.stage).toBe('confirmed');
    bridge.close();
  });

  test('unknown ceremony returns 404 and malformed assertions are rejected', async () => {
    const bridge = createPasskeyBridge({ port: 0 });
    const pending = bridge.signAssertion(new TextEncoder().encode('{}'));
    const parsed = decodeLink(bridge.lastLink() as string);
    const base = parsed.bases.find((b) => b.includes('127.0.0.1')) || parsed.bases[0];

    const missing = await fetch(`${base}/passkey-ceremony/deadbeef`);
    expect(missing.status).toBe(404);

    const bad = await fetch(`${base}/passkey-ceremony/${parsed.token}/response`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawId: 'x' }),
    });
    expect(bad.status).toBe(400);

    bridge.markError('test abort');
    await expect(pending).rejects.toThrow('test abort');
    bridge.close();
  });
});
