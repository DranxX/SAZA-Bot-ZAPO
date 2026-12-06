// By DranxX Creative
/**
 * Per-type replay coverage for `.runraw`: every shape a real capture can hold
 * goes through the handler with a recording socket. This keeps photo, live
 * photo, HD copy, album, live location, poll and video-note replays honest
 * instead of only the happy path being tested.
 *
 * Two replay sources, both covered:
 *   - the dump cache (`.rawmsg` → reply `.runraw`), which keeps original IDs and
 *     is therefore the path that can retarget children,
 *   - pasted JSON text, which has no IDs, so payloads must still go out intact.
 */
import { describe, expect, test } from 'bun:test';
import runraw from '../plugins/runraw.ts';
import { rememberRawDump } from '../src/lib/rawDump.ts';

const CHAT = '120363000000000000@g.us';
const MOTION_PHOTO = 12; // waE2E.MessageAssociation.MOTION_PHOTO
const MEDIA_ALBUM = 6; // waE2E.MessageAssociation.MEDIA_ALBUM

function spySock() {
  const sent: any[] = [];
  const sock = {
    message: {
      send: async (chat: string, payload: any, options: any) => {
        sent.push({ chat, payload, options });
        return { id: 'SENT-ID' };
      },
      downloadBytes: async () => new Uint8Array(),
    },
    getCredentials: () => ({ meJid: '628222@s.whatsapp.net' }),
  };
  return { sock, sent };
}

function fakeMessage(quoted: any): any {
  return {
    key: { remoteJid: CHAT, fromMe: true, id: 'CMD-1' },
    id: 'CMD-1',
    chat: CHAT,
    text: '.runraw',
    mtype: 'conversation',
    message: { conversation: '.runraw' },
    quoted,
    reply: async (text: string) => ({ text }),
  };
}

const ctx = (sock: any, overrides: any = {}): any => ({ sock, prefix: '.', args: [], q: '', isOwner: true, ...overrides });

const image = (extra: any = {}) => ({
  imageMessage: {
    url: 'https://mmg.whatsapp.net/x',
    mimetype: 'image/jpeg',
    mediaKey: 'a2V5',
    directPath: '/v/t62/x',
    fileSha256: 'c2hh',
    fileEncSha256: 'ZW5j',
    ...extra,
  },
});

/** Wraps content into an associated child of `parentID`. */
function child(parentID: string, kind: number, content: any, wrapped = false) {
  const payload = {
    messageContextInfo: {
      messageAssociation: {
        associationType: kind,
        parentMessageKey: { id: parentID, remoteJid: CHAT, fromMe: true },
      },
    },
    ...content,
  };
  // Some clients deliver children inside this wrapper; both shapes must replay.
  return wrapped ? { associatedChildMessage: { message: payload } } : payload;
}

const motionPhotoChild = (parentID: string, wrapped = false) =>
  child(parentID, MOTION_PHOTO, { videoMessage: { url: 'https://mmg.whatsapp.net/v', mimetype: 'video/mp4' } }, wrapped);

const albumItem = (parentID: string, url: string) => child(parentID, MEDIA_ALBUM, { imageMessage: { url, mimetype: 'image/jpeg' } });

/** Replays a captured bundle the way `.rawmsg` + reply `.runraw` does. */
async function replayCached(payloads: any[], overrides: any = {}) {
  const dumpID = 'DUMP-CACHE-1';
  rememberRawDump(
    dumpID,
    payloads.map((p, i) => ({ id: p.id ?? `PAYLOAD-${i}`, message: p.message ?? p, index: -1 })) as any,
  );
  const { sock, sent } = spySock();
  const quoted = { key: { id: dumpID }, message: { conversation: '' }, text: '' };
  await runraw.handler(fakeMessage(quoted), ctx(sock, overrides));
  return sent;
}

/** Replays pasted JSON text, which carries no message IDs. */
async function replayPasted(payloads: any[]) {
  const { sock, sent } = spySock();
  const quoted = {
    key: { id: 'PASTED-1' },
    message: { conversation: '' },
    text: payloads.map((p) => JSON.stringify(p)).join('\n'),
  };
  await runraw.handler(fakeMessage(quoted), ctx(sock));
  return sent;
}

describe('.runraw from a captured dump', () => {
  test('replays a photo unchanged with a fresh stanza ID', async () => {
    const sent = await replayCached([{ id: 'PHOTO-1', message: image() }]);
    expect(sent).toHaveLength(1);
    expect(sent[0].chat).toBe(CHAT);
    expect(sent[0].payload.imageMessage.mimetype).toBe('image/jpeg');
    expect(sent[0].options.id).toMatch(/^3EB0[0-9A-F]{16}$/);
  });

  test('replays a live photo pair and retargets the child', async () => {
    const sent = await replayCached([
      { id: 'PHOTO-1', message: image() },
      { id: 'LIVE-CHILD', message: motionPhotoChild('PHOTO-1') },
    ]);
    expect(sent).toHaveLength(2);
    const parentID = sent[0].options.id;
    const assoc = sent[1].payload.messageContextInfo.messageAssociation;
    expect(assoc.parentMessageKey.id).toBe(parentID);
    expect(assoc.parentMessageKey.remoteJid).toBe(CHAT);
    expect(assoc.parentMessageKey.fromMe).toBe(true);
    expect(sent[1].payload.videoMessage).toBeDefined();
  });

  test('retargets a child delivered inside associatedChildMessage', async () => {
    const sent = await replayCached([
      { id: 'PHOTO-1', message: image() },
      { id: 'LIVE-CHILD', message: motionPhotoChild('PHOTO-1', true) },
    ]);
    expect(sent).toHaveLength(2);
    const parentID = sent[0].options.id;
    const assoc = sent[1].payload.associatedChildMessage.message.messageContextInfo.messageAssociation;
    expect(assoc.parentMessageKey.id).toBe(parentID);
  });

  test('replays an album container plus items in order', async () => {
    const sent = await replayCached([
      { id: 'ALBUM-1', message: { albumMessage: { expectedImageCount: 2, expectedVideoCount: 0 } } },
      { id: 'ALBUM-ITEM-1', message: albumItem('ALBUM-1', 'https://mmg.whatsapp.net/a') },
      { id: 'ALBUM-ITEM-2', message: albumItem('ALBUM-1', 'https://mmg.whatsapp.net/b') },
    ]);
    expect(sent).toHaveLength(3);
    expect(sent[0].payload.albumMessage).toBeDefined();
    const albumID = sent[0].options.id;
    for (const item of sent.slice(1)) {
      expect(item.payload.messageContextInfo.messageAssociation.parentMessageKey.id).toBe(albumID);
    }
  });

  test('replays live location, poll and video note untouched', async () => {
    const liveLocation = {
      liveLocationMessage: { degreesLatitude: -6.2, degreesLongitude: 106.8, accuracyInMeters: 15, sequenceNumber: 7 },
    };
    const poll = {
      pollCreationMessage: {
        name: 'makan apa',
        options: [{ optionName: 'nasi' }, { optionName: 'mie' }],
        selectableOptionsCount: 1,
      },
    };
    const ptv = { ptvMessage: { url: 'https://mmg.whatsapp.net/ptv', mimetype: 'video/mp4' } };
    const voiceNote = { audioMessage: { url: 'https://mmg.whatsapp.net/a.ogg', mimetype: 'audio/ogg; codecs=opus', ptt: true } };
    const sticker = { stickerMessage: { url: 'https://mmg.whatsapp.net/s.webp', mimetype: 'image/webp' } };
    const document = { documentMessage: { url: 'https://mmg.whatsapp.net/d.pdf', fileName: 'laporan.pdf' } };
    const contact = { contactMessage: { displayName: 'Budi', vcard: 'BEGIN:VCARD' } };
    const location = { locationMessage: { degreesLatitude: -6.2, degreesLongitude: 106.8 } };
    const text = { extendedTextMessage: { text: 'cek https://example.com' } };

    for (const payload of [liveLocation, poll, ptv, voiceNote, sticker, document, contact, location, text]) {
      const sent = await replayCached([{ id: 'SINGLE', message: payload }]);
      expect(sent).toHaveLength(1);
      const key = Object.keys(payload)[0];
      const got = sent[0].payload[key];
      expect(got).toBeDefined();
      const num = (value: any) => (typeof value === 'number' ? value : Number(value?.low ?? value));
      for (const [field, value] of Object.entries((payload as any)[key])) {
        expect(typeof value === 'number' ? num(got[field]) : got[field]).toEqual(value);
      }
      expect(sent[0].payload.messageContextInfo ?? null).toBeNull();
    }
  });

  test('refuses a protocolMessage anywhere in the bundle without sending', async () => {
    const sent = await replayCached([
      { id: 'PHOTO-1', message: image() },
      { id: 'REVOKE', message: { protocolMessage: { type: 'REVOKE' } } },
    ]);
    expect(sent).toHaveLength(0);
  });

  test('replays exactly the numbered payload', async () => {
    const sent = await replayCached(
      [
        { id: 'ONE', message: image() },
        { id: 'TWO', message: image({ url: 'https://mmg.whatsapp.net/second' }) },
      ],
      { q: '2' },
    );
    expect(sent).toHaveLength(1);
    expect(sent[0].payload.imageMessage.url).toBe('https://mmg.whatsapp.net/second');
  });
});

describe('.runraw from pasted JSON', () => {
  test('relays every payload intact even though pasted dumps carry no IDs', async () => {
    const sent = await replayPasted([image(), motionPhotoChild('ORIGINAL-PARENT')]);
    expect(sent).toHaveLength(2);
    expect(sent[0].payload.imageMessage.mimetype).toBe('image/jpeg');
    expect(sent[1].payload.videoMessage).toBeDefined();
  });

  test('refuses a protocolMessage before sending anything', async () => {
    expect(await replayPasted([image(), { protocolMessage: { type: 'REVOKE' } }])).toHaveLength(0);
  });
});
