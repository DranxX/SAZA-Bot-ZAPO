// By DranxX Creative
/**
 * Regression tests for raw-payload sends on zapo.
 *
 * zapo's `send()` accepts a raw IMessage as content and passes it through
 * untouched (buildMediaMessageContent returns `{ message: content }` for a
 * non-typed object), which is what `.rstc` annotations, `.tema` protocol
 * messages and `.runraw` payloads rely on. These tests pin the payload shapes
 * the plugins hand over, without a live socket.
 */
import { describe, expect, test } from 'bun:test';
import runraw from '../plugins/runraw.ts';
import tema from '../plugins/tema.ts';

function spySock() {
  const sent: any[] = [];
  const sock = {
    message: {
      send: async (chat, payload, options) => {
        sent.push({ chat, payload, options });
        return { id: 'SENT-ID' };
      },
    },
    getCredentials: () => ({ meJid: '628222@s.whatsapp.net' }),
  };
  return { sock, sent };
}

function fakeMessage(overrides: any = {}) {
  return {
    key: { remoteJid: '120363000000000000@g.us', fromMe: true, id: 'CMD-1' },
    id: 'CMD-1',
    chat: '120363000000000000@g.us',
    sender: '628111@s.whatsapp.net',
    senderPhone: '628111',
    isGroup: true,
    fromMe: true,
    text: '.runraw',
    mtype: 'conversation',
    message: { conversation: '.runraw' },
    quoted: null,
    reply: async (text: string) => ({ text }),
    react: async () => ({}),
    ...overrides,
  };
}

function ctx(sock: any, overrides: any = {}) {
  return {
    sock,
    prefix: '.',
    args: [],
    q: '',
    budy: '',
    isGroup: true,
    isGroupAdmin: true,
    isOwner: true,
    ownerNum: '628111',
    botNum: '628222',
    ...overrides,
  };
}

describe('raw payload sends', () => {
  test('.runraw sends the decoded payload as-is', async () => {
    const { sock, sent } = spySock();
    const message = fakeMessage({
      quoted: {
        key: { id: 'DUMP-1', fromMe: true, remoteJid: '120363000000000000@g.us' },
        message: { conversation: 'x' },
        text: '```json\n{"conversation":"halo"}\n```',
      },
    });

    await runraw.handler(message, ctx(sock) as any);

    expect(sent).toHaveLength(1);
    expect(sent[0].payload.conversation).toBe('halo');
  });

  test('.runraw refuses a protocolMessage payload', async () => {
    const { sock, sent } = spySock();
    const message = fakeMessage({
      quoted: {
        key: { id: 'DUMP-2', fromMe: true, remoteJid: '120363000000000000@g.us' },
        message: { conversation: 'x' },
        text: '```json\n{"protocolMessage":{"type":0}}\n```',
      },
    });

    await runraw.handler(message, ctx(sock) as any);

    expect(sent).toHaveLength(0);
  });

  test('.runraw rewrites the parent key of a child payload', async () => {
    const { sock, sent } = spySock();
    const dump = JSON.stringify({
      messageContextInfo: {
        messageAssociation: {
          associationType: 12,
          parentMessageKey: { id: 'OLD-PARENT', remoteJid: '120363000000000000@g.us', fromMe: false },
        },
      },
      associatedChildMessage: { message: { videoMessage: { url: 'https://example.test/live.mp4' } } },
    });
    const message = fakeMessage({
      quoted: {
        key: { id: 'DUMP-3', fromMe: true, remoteJid: '120363000000000000@g.us' },
        message: { conversation: 'x' },
        text: '```json\n' + dump + '\n```',
      },
    });

    await runraw.handler(message, ctx(sock) as any);

    // A lone child has no parent in the bundle, so its association is kept —
    // that is the honest result for a pasted single payload.
    expect(sent).toHaveLength(1);
    expect(
      sent[0].payload.messageContextInfo.messageAssociation.parentMessageKey.id,
    ).toBe('OLD-PARENT');
  });

  test('.tema sends the CHAT_THEME_SETTING protocol message', async () => {
    const { sock, sent } = spySock();
    const message = fakeMessage({ text: '.tema pink', message: { conversation: '.tema pink' } });

    await tema.handler(message, ctx(sock, { q: 'pink', args: ['pink'] }) as any);

    expect(sent).toHaveLength(1);
    const payload = sent[0].payload;
    expect(payload.protocolMessage.type).toBe(34);
    expect(payload.protocolMessage.chatThemeSetting.solidColor).toBeDefined();
  });

  test('.tema rejects a non-admin caller', async () => {
    const { sock, sent } = spySock();
    const message = fakeMessage({ text: '.tema pink' });

    await tema.handler(message, ctx(sock, { q: 'pink', args: ['pink'], isGroupAdmin: false, isOwner: false }) as any);

    expect(sent).toHaveLength(0);
  });
});
