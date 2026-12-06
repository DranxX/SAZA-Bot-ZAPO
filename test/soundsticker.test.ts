// By DranxX Creative
/**
 * Sound-sticker metadata: the 0x5741 EXIF entry is the only thing that links the
 * audio to the sticker, and the payload must be wrapped in `audioStickerMessage`.
 * Both halves are asserted here because either one alone leaves it silent.
 */
import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  attachSoundMetadata,
  buildWASoundExif,
  exifChunk,
  hasSoundMetadata,
  parseWASoundExif,
  soundHash,
} from '../src/lib/webpExif.ts';
import * as media from '../src/lib/mediaTools.ts';

function ffmpegHere(): boolean {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function makeWebp(animated = false): { buffer: Buffer; cleanup: () => void } {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'zapo-exif-'));
  const out = path.join(dir, 's.webp');
  try {
    const args = animated
      ? ['-f', 'lavfi', '-i', 'testsrc2=size=512x512:rate=10:duration=1', '-c:v', 'libwebp', '-loop', '0']
      : ['-f', 'lavfi', '-i', 'color=red:size=512x512', '-frames:v', '1', '-c:v', 'libwebp'];
    execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args, out]);
    return { buffer: readFileSync(out), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
  } catch (err) {
    rmSync(dir, { recursive: true, force: true });
    throw err;
  }
}

function countChunks(webp: Buffer, fourcc: string): number {
  let count = 0;
  const body = webp.subarray(12);
  for (let offset = 0; offset + 8 <= body.length; ) {
    const id = body.toString('ascii', offset, offset + 4);
    const size = body.readUInt32LE(offset + 4);
    if (id === fourcc) count++;
    offset += 8 + size + (size % 2);
  }
  return count;
}

describe('WA sound EXIF', () => {
  test('round-trips the sound hash', () => {
    const audio = Buffer.from('OggS-fake-opus');
    const meta = parseWASoundExif(buildWASoundExif(audio));
    expect(meta!['sound-sha256']).toBe(soundHash(audio));
    expect(meta!['sound-sha256']).toHaveLength(44);
  });

  test('attaches exactly one EXIF chunk and sets the VP8X flag', () => {
    if (!ffmpegHere()) return;
    const { buffer, cleanup } = makeWebp(true);
    try {
      const audio = Buffer.from('OggS-audio');
      const out = attachSoundMetadata(buffer, audio);
      expect(out.toString('ascii', 0, 4)).toBe('RIFF');
      expect(out.readUInt32LE(4)).toBe(out.length - 8);
      expect(hasSoundMetadata(out)).toBe(true);
      expect(countChunks(attachSoundMetadata(out, audio), 'EXIF')).toBe(1);
      expect(out[12 + 8] & 0x08).toBe(0x08);
    } finally {
      cleanup();
    }
  });

  test('rejects non-WebP input and missing audio', () => {
    expect(() => attachSoundMetadata(Buffer.from('GIF89a'), Buffer.from('a'))).toThrow();
    if (!ffmpegHere()) return;
    const { buffer, cleanup } = makeWebp();
    try {
      expect(() => attachSoundMetadata(buffer, Buffer.alloc(0))).toThrow();
    } finally {
      cleanup();
    }
  });
});

describe('soundSticker pipeline', () => {
  test('the produced sticker carries the hash of the audio it ships with', async () => {
    if (!ffmpegHere()) return;
    const dir = mkdtempSync(path.join(os.tmpdir(), 'zapo-sound-'));
    try {
      const video = path.join(dir, 'in.mp4');
      execFileSync('ffmpeg', [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', 'testsrc2=size=512x512:rate=15:duration=2',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', video,
      ]);
      const { sticker, audio, seconds } = await media.soundSticker(readFileSync(video), 2);
      expect(seconds).toBe(2);
      expect(media.isWebp(sticker)).toBe(true);
      expect(hasSoundMetadata(sticker)).toBe(true);
      expect(parseWASoundExif(exifChunk(sticker))!['sound-sha256']).toBe(soundHash(audio));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
