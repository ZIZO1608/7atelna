import { createWriteStream } from 'node:fs';
import { open, rename, rm } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseFile } from 'music-metadata';
import { Refusal } from './errors.ts';
import { randomKey } from './secrets.ts';
import { cleanText, titleFromFileName } from '../shared/text.ts';

export type Received = {
  stored: string;
  ext: string;
  mime: string;
  bytes: number;
  kbps: number | null;
  lossless: boolean;
  seconds: number | null;
  title: string;
  artist: string;
};

const MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  wav: 'audio/wav',
  aiff: 'audio/aiff',
  ogg: 'audio/ogg',
};

/** Decides what a file is from its first bytes. The name and type a phone sends are never trusted. */
export const audioKind = (head: Buffer): string | null => {
  const ascii = (from: number, to: number) => head.toString('latin1', from, to);
  if (ascii(0, 3) === 'ID3') return 'mp3';
  if (ascii(0, 4) === 'fLaC') return 'flac';
  if (ascii(0, 4) === 'OggS') return 'ogg';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return 'wav';
  if (ascii(0, 4) === 'FORM' && /^AIF[FC]$/.test(ascii(8, 12))) return 'aiff';
  if (ascii(4, 8) === 'ftyp') return 'm4a';
  if (head[0] === 0xff && ((head[1] ?? 0) & 0xe0) === 0xe0) {
    const layer = ((head[1] ?? 0) >> 1) & 0b11;
    if (layer === 0b01) return 'mp3';
    if (layer === 0b00 && ((head[1] ?? 0) & 0xf0) === 0xf0) return 'aac';
  }
  return null;
};

/** Streams an upload to disk, checks that it really is a song, and reads its tags. */
export const receiveSong = async (
  incoming: IncomingMessage,
  options: { dir: string; id: string; fileName: string; maxBytes: number },
): Promise<Received> => {
  const { dir, id, fileName, maxBytes } = options;
  const announced = Number(incoming.headers['content-length'] ?? 0);
  if (announced > maxBytes) throw new Refusal('too-big');

  // Each try writes its own file, so two tries of one upload cannot mix.
  const temp = join(dir, `${id}.${randomKey(6)}.part`);
  let bytes = 0;
  const cap = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length;
      if (bytes > maxBytes) done(new Refusal('too-big'));
      else done(null, chunk);
    },
  });

  let ready = temp;
  try {
    await pipeline(incoming, cap, createWriteStream(temp, { flags: 'w', mode: 0o600 }));
    if (bytes === 0 || (announced > 0 && bytes !== announced)) throw new Refusal('bad-request');
    const ext = audioKind(await firstBytes(temp));
    if (!ext) throw new Refusal('not-audio');
    ready = join(dir, `${id}.${ext}`);
    await rename(temp, ready);
    return { stored: `${id}.${ext}`, ext, mime: MIME[ext] ?? 'application/octet-stream', bytes, ...(await readTags(ready, fileName)) };
  } catch (error) {
    await rm(ready, { force: true });
    throw error;
  }
};

const firstBytes = async (path: string): Promise<Buffer> => {
  const file = await open(path);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(64), 0, 64, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
};

const readTags = async (path: string, fileName: string) => {
  const info = await parseFile(path, { skipCovers: true, duration: false }).catch(() => {
    throw new Refusal('not-audio');
  });
  if (info.format.hasVideo) throw new Refusal('video');
  if (info.format.hasAudio === false || !info.format.sampleRate) throw new Refusal('not-audio');
  const fromName = titleFromFileName(cleanText(fileName, 200));
  const title = cleanText(info.common.title, 160);
  const artist = cleanText(info.common.artist, 120);
  return {
    kbps: info.format.bitrate ? Math.round(info.format.bitrate / 1000) : null,
    lossless: Boolean(info.format.lossless),
    seconds: info.format.duration ? Math.round(info.format.duration) : null,
    title: title || fromName.title,
    artist: title ? artist : fromName.artist,
  };
};
