// By DranxX Creative
/**
 * Unit tests for `.rawmsg` / `.runraw` plumbing: associated-child indexing,
 * bundle assembly and enrichment, and JSON payload extraction from a dump.
 */
import { describe, expect, test } from 'bun:test';
import { clearAssociated, lookupAssociated, rememberAssociated } from '../src/lib/associatedCache.ts';
import { remember } from '../src/lib/mediaCache.ts';
import { buildRawBundle, enrichBundle } from '../src/lib/rawBundle.ts';
import { extractJsonObjects, parsePayloads } from '../src/lib/rawJson.ts';

const MOTION_PHOTO = 12;

function livePhotoChild(parentID: string, id: string): any {
  return {
    messageContextInfo: {
      messageAssociation: {
        associationType: MOTION_PHOTO,
        parentMessageKey: { id: parentID, remoteJid: '120363000000000001@g.us', fromMe: false },
      },
    },
    associatedChildMessage: {
      message: { videoMessage: { url: 'https://example.test/live.mp4', seconds: 2 } },
    },
  };
}

describe('associated cache', () => {
  test('indexes a child under its parent and dedupes redelivery', () => {
    clearAssociated();
    rememberAssociated('CHILD-A', livePhotoChild('PARENT-A', 'CHILD-A'));
    rememberAssociated('CHILD-A', livePhotoChild('PARENT-A', 'CHILD-A'));
    const children = lookupAssociated('PARENT-A');
    expect(children).toHaveLength(1);
    expect(children[0].id).toBe('CHILD-A');
  });

  test('ignores a message without an association or with itself as parent', () => {
    clearAssociated();
    rememberAssociated('SELF-1', { conversation: 'halo' });
    rememberAssociated('SELF-2', livePhotoChild('SELF-2', 'SELF-2'));
    expect(lookupAssociated('SELF-1')).toHaveLength(0);
    expect(lookupAssociated('SELF-2')).toHaveLength(0);
  });
});

describe('raw bundle', () => {
  test('dumps parent plus child for a live photo', () => {
    clearAssociated();
    remember('BUNDLE-PARENT', { imageMessage: { url: 'https://example.test/p.jpg' } });
    rememberAssociated('BUNDLE-CHILD', livePhotoChild('BUNDLE-PARENT', 'BUNDLE-CHILD'));

    const { rootID, payloads } = buildRawBundle('BUNDLE-PARENT');
    expect(rootID).toBe('BUNDLE-PARENT');
    expect(payloads).toHaveLength(2);
    expect(payloads[1].id).toBe('BUNDLE-CHILD');
  });

  test('enrichBundle recovers a child missing from an old dump', () => {
    clearAssociated();
    remember('ENRICH-PARENT', { imageMessage: { url: 'https://example.test/p.jpg' } });
    rememberAssociated('ENRICH-CHILD', livePhotoChild('ENRICH-PARENT', 'ENRICH-CHILD'));

    const stored = [{ id: 'ENRICH-PARENT', message: { imageMessage: {} }, index: -1 }];
    const enriched = enrichBundle(stored);
    expect(enriched).toHaveLength(2);
    expect(enriched[1].id).toBe('ENRICH-CHILD');
  });

  test('enrichBundle is idempotent', () => {
    clearAssociated();
    remember('IDEMP-PARENT', { imageMessage: {} });
    rememberAssociated('IDEMP-CHILD', livePhotoChild('IDEMP-PARENT', 'IDEMP-CHILD'));

    const once = enrichBundle([{ id: 'IDEMP-PARENT', message: { imageMessage: {} }, index: -1 }]);
    const twice = enrichBundle(once);
    expect(twice).toHaveLength(once.length);
  });
});

describe('json payload extraction', () => {
  test('finds every top-level object, ignoring braces inside strings', () => {
    const text = '```json\n{"conversation":"a } b"}\n```\n```json\n{"imageMessage":{"caption":"x"}}\n```';
    const objects = extractJsonObjects(text);
    expect(objects).toHaveLength(2);
    expect(JSON.parse(objects[0]).conversation).toBe('a } b');
  });

  test('decodes a dump back into payloads, including base64 binary fields', () => {
    const dump = '{"imageMessage":{"mediaKey":"b64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="}}';
    const payloads = parsePayloads(dump);
    expect(payloads).toHaveLength(1);
    expect(payloads[0].message.imageMessage.mediaKey.length).toBe(32);
  });

  test('skips blocks that are not message payloads', () => {
    expect(parsePayloads('{"nothing": 1}')).toHaveLength(0);
  });
});
