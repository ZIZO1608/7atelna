import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { DjSong } from '../shared/types.ts';
import { startApp } from './helpers.ts';

let app: Awaited<ReturnType<typeof startApp>>;
before(async () => (app = await startApp()));
after(() => app.stop());

const fixture = (name: string) => new Uint8Array(readFileSync(join(import.meta.dirname, 'fixtures', name)));
const TAMALLY = { pick: { source: 'deezer', id: '81102882' } };
const upload = (code: string, id: string, query = '') => `/api/p/${code}/files/${id.padEnd(20, 'x')}?${query}`;

test('a song file arrives, keeps its tags, and only the DJ can download it', async () => {
  const p = await app.party();
  const guest = app.browser();
  const sent = await guest.put(upload(p.code, 'first-upload', 'file=track01.mp3&name=Maya&color=5'), fixture('tagged.mp3'));
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.deepEqual([sent.body.song.title, sent.body.song.artist, sent.body.song.color, sent.body.song.seconds], ['يا مال الشام', 'صباح فخري', 5, 3]);

  const retry = await guest.put(upload(p.code, 'first-upload', 'file=track01.mp3'), fixture('tagged.mp3'));
  assert.equal(retry.body.song.id, sent.body.song.id, 'a retry on bad internet does not send it twice');
  assert.equal(readdirSync(app.config.uploadDir).length, 1);

  const dj = await app.dj(p);
  const line = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  const { file } = await line.until(() => line.songs().get(sent.body.song.id));
  assert.deepEqual([file?.name, file?.kbps, file?.lossless, file?.savedAt], ['صباح فخري - يا مال الشام.mp3', 96, false, null]);

  const path = `/api/dj/${p.code}/files/${file?.id}`;
  const whole = await dj.get(path);
  assert.deepEqual(Buffer.from(whole.body), Buffer.from(fixture('tagged.mp3')));
  assert.match(whole.headers.get('content-disposition') ?? '', /^attachment; .*filename\*=UTF-8''%D8%B5/);
  const part = await dj.get(path, { range: 'bytes=10-19' });
  assert.deepEqual([part.status, part.body.length, part.headers.get('content-range')], [206, 10, `bytes 10-19/${fixture('tagged.mp3').length}`]);
  assert.equal((await dj.get(path, { range: 'bytes=99999999-' })).status, 416);
  assert.equal((await guest.get(path)).status, 401);

  await dj.post(`${path}/saved`);
  await line.until(() => line.songs().get(sent.body.song.id)?.file?.savedAt);
  await line.close();
});

test('a typed title wins over the file name, and a file for a waiting song joins it', async () => {
  const p = await app.party('x', { cooldownMin: 0 });
  const [a, b] = [app.browser(), app.browser()];
  const asked = (await a.post(`/api/p/${p.code}/songs`, { text: 'Whatever' })).body.song;
  const sent = await b.put(upload(p.code, 'joining', 'file=AUD-20261225-WA0001.m4a&title=whatever'), fixture('voice.m4a'));
  assert.deepEqual([sent.body.song.id, sent.body.merged, sent.body.song.votes], [asked.id, true, 2]);
});

test('two songs that WhatsApp gave the same name stay two requests', async () => {
  const p = await app.party();
  const send = async (id: string, song: string) => (await app.browser().put(upload(p.code, id, 'file=AUD-20261225-WA0001.mp3'), fixture(song))).body;
  const [one, two] = [await send('from-maya', 'plain.mp3'), await send('from-karim', 'voice.m4a')];
  assert.deepEqual([two.merged, two.song.votes], [false, 1]);
  assert.notEqual(one.song.id, two.song.id);
});

test('files that are not songs are refused and leave nothing behind', async () => {
  const p = await app.party();
  const guest = app.browser();
  const before = readdirSync(app.config.uploadDir).length;
  const text = await guest.put(upload(p.code, 'fake', 'file=song.mp3'), new TextEncoder().encode('<script>alert(1)</script>'.repeat(20)));
  assert.deepEqual([text.status, text.body.error], [415, 'not-audio']);
  const video = await guest.put(upload(p.code, 'clip', 'file=clip.mp4'), fixture('clip.mp4'));
  assert.deepEqual([video.status, video.body.error], [415, 'video']);
  const junk = new Uint8Array(4000).fill(7);
  junk.set(new TextEncoder().encode('ID3'));
  assert.equal((await guest.put(upload(p.code, 'junk', 'file=a.mp3'), junk)).status, 415);
  const big = await guest.put(upload(p.code, 'big', 'file=a.mp3'), new Uint8Array(1_100_000));
  assert.deepEqual([big.status, big.body.error], [413, 'too-big']);
  assert.equal(readdirSync(app.config.uploadDir).length, before);
  assert.equal((await guest.post(`/api/p/${p.code}/songs`, TAMALLY)).status, 200, 'a refused file does not use up the turn');
});

test('the DJ can ask for the file, and only people who want the song can send it', async () => {
  const p = await app.party();
  const [guest, stranger] = [app.browser(), app.browser()];
  const line = await guest.live(`/api/p/${p.code}/live`);
  const { song } = (await guest.post(`/api/p/${p.code}/songs`, TAMALLY)).body;
  const dj = await app.dj(p);
  await dj.post(`/api/dj/${p.code}/songs/${song.id}`, { action: 'ask-file' });
  await line.until(() => line.songs().get(song.id)?.needsFile);
  assert.equal((await stranger.put(upload(p.code, 'nope', `song=${song.id}`), fixture('plain.mp3'))).status, 404);
  const sent = await guest.put(upload(p.code, 'here', `song=${song.id}`), fixture('plain.mp3'));
  assert.deepEqual([sent.status, sent.body.song.title, sent.body.song.needsFile], [200, 'Tamally Maak', false], 'sent even though the guest is waiting for a new turn');
  await line.close();
});

test('a file the DJ asked for is welcome even while requests are paused', async () => {
  const p = await app.party();
  const dj = await app.dj(p);
  const guest = app.browser();
  const { body } = await guest.post(`/api/p/${p.code}/songs`, TAMALLY);
  const send = (id: string) => guest.put(upload(p.code, id, `file=a.mp3&song=${body.song.id}`), fixture('plain.mp3'));
  assert.equal((await send('not-asked-for')).status, 404);
  await dj.post(`/api/dj/${p.code}/songs/${body.song.id}`, { action: 'ask-file' });
  await dj.post(`/api/dj/${p.code}/settings`, { open: false });
  assert.equal((await send('asked-for')).status, 200);
});

test('a phone hears no before it sends a file, not in the middle of it', async () => {
  const p = await app.party('x', { cooldownMin: 10 });
  const guest = app.browser();
  const asks = async (id: string, query = '') => {
    const { status, body } = await guest.get(upload(p.code, id, query));
    return status === 200 ? body.arrived : body.error;
  };
  assert.equal(await asks('a-song', 'size=900000'), null, 'nothing speaks against it');
  assert.equal(await asks('a-song', 'size=1100000'), 'too-big');
  assert.equal((await guest.get(`/api/p/${p.code}/files/short`)).body.error, 'bad-request');

  await app.admin.patch(`/api/admin/parties/${p.id}`, { open: false });
  assert.equal(await asks('a-song'), 'closed');
  await app.admin.patch(`/api/admin/parties/${p.id}`, { open: true });

  const { song } = (await guest.put(upload(p.code, 'a-song', 'file=a.mp3'), fixture('plain.mp3'))).body;
  assert.equal((await asks('a-song')).song.id, song.id, 'the last try did arrive, so it is not sent again');
  assert.equal(await asks('another'), 'cooldown');
  assert.equal(await asks('another', `song=${song.id}`), 'not-found', 'nobody asked for that file');

  const { song: wanted } = (await app.browser().post(`/api/p/${p.code}/songs`, TAMALLY)).body;
  assert.equal(await asks('another', `song=${wanted.id}`), 'not-found', 'a song of somebody else');
});

test('a phone hears that the disk is full or that it sent too much before it sends more', async (t) => {
  const small = await startApp({ maxPartyMb: 0 });
  t.after(small.stop);
  const full = await small.party();
  assert.equal((await small.browser().get(upload(full.code, 'no-room'))).body.error, 'storage-full');

  const p = await app.party('x', { cooldownMin: 0 });
  const guest = app.browser();
  const ask = async () => (await guest.get(upload(p.code, 'one-more'))).body;
  for (let i = 0; i < 40; i++) assert.deepEqual(await ask(), { arrived: null }, 'asking alone uses nothing up');
  const junk = new TextEncoder().encode('not a song at all');
  let sent = 0;
  while ((await guest.put(upload(p.code, `junk-${sent}`, 'file=a.mp3'), junk)).status !== 429) assert.ok(++sent < 100);
  assert.equal((await ask()).error, 'too-fast');
});

test('the DJ only sees that a file is missing while it still helps', async () => {
  const p = await app.party();
  const { song } = (await app.browser().post(`/api/p/${p.code}/songs`, TAMALLY)).body;
  const dj = await app.dj(p);
  const line = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  const press = (action: string) => dj.post(`/api/dj/${p.code}/songs/${song.id}`, { action });
  await press('ask-file');
  await press('next');
  await line.until(() => line.songs().get(song.id)?.status === 'next' && line.songs().get(song.id)?.needsFile);
  await press('play');
  await line.until(() => line.songs().get(song.id)?.status === 'playing' && !line.songs().get(song.id)?.needsFile);
  await line.close();
});
