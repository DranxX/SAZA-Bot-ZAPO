// By DranxX Creative
/**
 * `.rawmsg` / `.runraw` plumbing that broke in the field:
 *
 *   - The dump cache was in memory, so after any restart `.runraw` answered
 *     "Payload JSON nggak ketemu di pesan yang di-reply." for a dump that was
 *     still in the chat. It now lives in SQLite.
 *   - `.rawmsg` printed plain text with ``` fences instead of the rich code
 *     block the Go bots produce.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import rawmsg from '../plugins/rawmsg.ts';
import runraw from '../plugins/runraw.ts';
import { clearRawDumps, dumpCount, lookupRawDump, rememberRawDump } from '../src/lib/rawDump.ts';
import { getDB } from '../src/lib/sqlite.ts';

const CHAT = '120363000000000000@g.us';

function spySock() {
  const sent: any[] = [];
  const sock = {
    message: {
      send: async (chat: string, payload: any, options: any) => {
        sent.push({ chat, payload, options });
        return { id: options?.id ?? 'SENT-ID' };
      },
      downloadBytes: async () => new Uint8Array(),
    },
    getCredentials: () => ({ meJid: '628222@s.whatsapp.net' }),
  };
  return { sock, sent };
}

function fakeMessage(overrides: any = {}) {
  return {
    key: { remoteJid: CHAT, fromMe: true, id: 'CMD-1' },
    id: 'CMD-1',
    chat: CHAT,
    text: '.rawmsg',
    mtype: 'conversation',
    message: { conversation: '.rawmsg' },
    quoted: null,
    event: { id: 'CMD-1' },
    reply: async (text: string) => ({ text }),
    ...overrides,
  };
}

const ctx = (sock: any, overrides: any = {}): any => ({ sock, prefix: '.', args: [], q: '', isOwner: true, ...overrides });

const image = () => ({
  imageMessage: {
    url: 'https://mmg.whatsapp.net/x',
    mimetype: 'image/jpeg',
    directPath: '/v/t62/x',
    mediaKey: 'a2V5',
  },
});

afterEach(() => {
  clearRawDumps();
});

describe('raw dump cache survives a restart', () => {
  test('a stored dump is readable from SQLite, not just from memory', () => {
    rememberRawDump('DUMP-PERSIST', [{ id: 'PHOTO-1', message: image(), index: -1 }] as any);
    expect(lookupRawDump('DUMP-PERSIST')).toHaveLength(1);

    const db = getDB('db/media/rawdumps.db');
    const row: any = db.query('SELECT COUNT(*) AS n FROM raw_dump WHERE dump_id = ?').get('DUMP-PERSIST');
    expect(Number(row.n)).toBe(1);
  });

  test('re-dumping the same bundle replaces it instead of duplicating', () => {
    const payload = [{ id: 'PHOTO-1', message: image(), index: -1 }] as any;
    rememberRawDump('DUMP-TWICE', payload);
    rememberRawDump('DUMP-TWICE', payload);
    expect(lookupRawDump('DUMP-TWICE')).toHaveLength(1);
    expect(dumpCount()).toBeGreaterThan(0);
  });

  test('.runraw replays a cached dump and retargets children', async () => {
    rememberRawDump('DUMP-REPLAY', [
      { id: 'PHOTO-1', message: image(), index: -1 },
      {
        id: 'CHILD',
        index: -1,
        message: {
          messageContextInfo: {
            messageAssociation: {
              associationType: 12,
              parentMessageKey: { id: 'PHOTO-1', remoteJid: CHAT, fromMe: true },
            },
          },
          videoMessage: { url: 'https://mmg.whatsapp.net/v', mimetype: 'video/mp4' },
        },
      },
    ] as any);

    const { sock, sent } = spySock();
    const message = fakeMessage({
      text: '.runraw',
      quoted: { key: { id: 'DUMP-REPLAY' }, message: { conversation: '' }, text: '' },
    });
    await runraw.handler(message, ctx(sock));

    expect(sent).toHaveLength(2);
    const parentID = sent[0].options.id;
    expect(sent[1].payload.messageContextInfo.messageAssociation.parentMessageKey.id).toBe(parentID);
  });

  test('a dump the cache does not know still replays from pasted JSON', async () => {
    const { sock, sent } = spySock();
    const message = fakeMessage({
      quoted: { key: { id: 'UNKNOWN-DUMP' }, message: { conversation: '' }, text: JSON.stringify(image()) },
    });
    await runraw.handler(message, ctx(sock));
    expect(sent).toHaveLength(1);
  });
});

describe('.rawmsg renders a rich code block', () => {
  test('sends through the rich builder and caches under the chosen ID', async () => {
    const { sock, sent } = spySock();
    const message = fakeMessage({
      text: '.rawmsg',
      quoted: { key: { id: 'RAW-1' }, message: image(), text: '' },
    });

    await rawmsg.handler(message, ctx(sock));

    expect(sent).toHaveLength(1);
    const payload = sent[0].payload;
    const findRich = (node: any, depth = 0): any => {
      if (!node || typeof node !== 'object' || depth > 6) return null;
      if (node.richResponseMessage) return node.richResponseMessage;
      if (node.interactiveMessage) return node.interactiveMessage;
      for (const value of Object.values(node)) {
        const found = findRich(value, depth + 1);
        if (found) return found;
      }
      return null;
    };
    const rich = findRich(payload);
    expect(rich).not.toBeNull();
    expect(JSON.stringify(rich)).toContain('mmg.whatsapp.net');

    const dumpID = sent[0].options.id;
    expect(dumpID).toMatch(/^3EB0[0-9A-F]{16}$/);
    expect(lookupRawDump(dumpID).length).toBeGreaterThan(0);
  });
});
