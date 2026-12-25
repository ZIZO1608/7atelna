import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { DjSong, ScreenSong } from '../shared/types.ts';
import { PASSWORD, startApp } from './helpers.ts';

let app: Awaited<ReturnType<typeof startApp>>;
before(async () => (app = await startApp()));
after(() => app.stop());

const fixture = (name: string) => new Uint8Array(readFileSync(join(import.meta.dirname, 'fixtures', name)));
const TAMALLY = { pick: { source: 'deezer', id: '81102882' } };
const RICK = { pick: { source: 'deezer', id: '3786363472' } };
const upload = (code: string, id: string, query = '') => `/api/p/${code}/files/${id.padEnd(20, 'x')}?${query}`;

test('search finds an Arabic query and shows one recording once', async () => {
  const p = await app.party();
  const { body } = await app.browser().get(`/api/p/${p.code}/search?q=${encodeURIComponent('تملي معاك')}`);
  assert.deepEqual(body.tracks.map((t: { title: string }) => t.title), ['Tamally Maak', 'تملي معاك (ميكس)', 'Yalla']);
  assert.equal(body.down, false);
});

test('when every song source is down the page is told, and typing still works', async () => {
  const p = await app.party();
  app.music.breakIt(true);
  const guest = app.browser();
  const { body } = await guest.get(`/api/p/${p.code}/search?q=nothing-cached`);
  assert.deepEqual(body, { tracks: [], down: true });
  assert.equal((await guest.post(`/api/p/${p.code}/songs`, { text: 'أي شي لفيروز' })).status, 200);
  app.music.breakIt(false);
  const again = await guest.get(`/api/p/${p.code}/search?q=nothing-cached`);
  assert.equal(again.body.down, false, 'a failure is not remembered');
});

test('an answer from only half the sources is asked for again soon', async (t) => {
  const half = await startApp();
  t.after(half.stop);
  const p = await half.party();
  const guest = half.browser();
  const found = async () => (await guest.get(`/api/p/${p.code}/search?q=never`)).body.tracks.map((song: { title: string }) => song.title);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  half.music.breakIt('deezer');
  assert.deepEqual(await found(), ['Yalla']);
  half.music.breakIt(false);
  assert.deepEqual(await found(), ['Yalla'], 'not at once, or a source that is down would be asked with every letter');
  t.mock.timers.tick(20_000);
  const whole = await found();
  assert.equal(whole[0], 'Never Gonna Give You Up');
  const calls = half.music.calls.length;
  t.mock.timers.tick(20 * 60_000);
  assert.deepEqual([await found(), half.music.calls.length], [whole, calls], 'a whole answer is remembered');
});

test('the second request for a song counts as a vote', async () => {
  const p = await app.party();
  const [maya, karim] = [app.browser(), app.browser()];
  const first = await maya.post(`/api/p/${p.code}/songs`, { ...TAMALLY, name: 'Maya' });
  assert.equal(first.body.merged, false);
  assert.equal(first.body.song.title, 'Tamally Maak');
  const second = await karim.post(`/api/p/${p.code}/songs`, { ...TAMALLY, name: 'Karim' });
  assert.deepEqual([second.body.merged, second.body.song.votes, second.body.song.id], [true, 2, first.body.song.id]);
  assert.equal(second.body.nextAskAt, 0, 'voting this way does not use up the turn');
  const third = await karim.post(`/api/p/${p.code}/songs`, TAMALLY);
  assert.equal(third.body.song.votes, 2, 'one phone is one vote');
});

test('a guest waits between requests, and can take one back', async () => {
  const p = await app.party('x', { cooldownMin: 10 });
  const guest = app.browser();
  const { body } = await guest.post(`/api/p/${p.code}/songs`, TAMALLY);
  const refused = await guest.post(`/api/p/${p.code}/songs`, RICK);
  assert.deepEqual([refused.status, refused.body.error], [429, 'cooldown']);
  assert.ok(refused.body.retryAt > Date.now() + 9 * 60_000);
  assert.equal((await guest.del(`/api/p/${p.code}/songs/${body.song.id}`)).status, 200);
  assert.equal((await guest.post(`/api/p/${p.code}/songs`, RICK)).status, 200);
});

test('someone else’s request cannot be taken back, and votes keep a song alive', async () => {
  const p = await app.party();
  const [owner, other] = [app.browser(), app.browser()];
  const { song } = (await owner.post(`/api/p/${p.code}/songs`, TAMALLY)).body;
  await other.post(`/api/p/${p.code}/songs/${song.id}/vote`, { on: true });
  assert.equal((await other.del(`/api/p/${p.code}/songs/${song.id}`)).status, 403);
  assert.equal((await owner.del(`/api/p/${p.code}/songs/${song.id}`)).status, 200);
  const dj = await (await app.dj(p)).live<DjSong>(`/api/dj/${p.code}/live`);
  assert.equal((await dj.until((m) => m[0]?.type === 'hello' && m[0])).songs[0]?.votes, 1);
  await dj.close();
});

test('taking a request back gives the turn back only when it really leaves the list', async (t) => {
  // Its own server, because this test moves the clock.
  const slow = await startApp();
  t.after(slow.stop);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const p = await slow.party('x', { cooldownMin: 10 });
  const [guest, friend] = [slow.browser(), slow.browser()];
  const ask = async (song: object) => (await guest.post(`/api/p/${p.code}/songs`, song)).body;
  const takeBack = async (id: number) => (await guest.del(`/api/p/${p.code}/songs/${id}`)).body.nextAskAt;

  const wanted = await ask(TAMALLY);
  await friend.post(`/api/p/${p.code}/songs/${wanted.song.id}/vote`, { on: true });
  assert.equal(await takeBack(wanted.song.id), wanted.nextAskAt, 'the friend still wants it, so the turn stays used');
  assert.equal((await ask(RICK)).error, 'cooldown');

  t.mock.timers.tick(11 * 60_000);
  const older = await ask(RICK);
  t.mock.timers.tick(11 * 60_000);
  const newer = await ask({ text: 'أي شي لفيروز' });
  assert.equal(await takeBack(older.song.id), newer.nextAskAt, 'the newer request keeps its wait');
  assert.equal(await takeBack(newer.song.id), 0);
  assert.equal((await ask(RICK)).merged, false);
});

test('typed words stay between the guest and the DJ until the DJ picks the song', async () => {
  const p = await app.party();
  const [writer, stranger] = [app.browser(), app.browser()];
  await writer.get(`/api/p/${p.code}`);
  const mine = await writer.live(`/api/p/${p.code}/live`);
  const theirs = await stranger.live(`/api/p/${p.code}/live`);
  const wall = await app.browser().live<ScreenSong>(`/api/p/${p.code}/screen`);
  const { song } = (await writer.post(`/api/p/${p.code}/songs`, { text: 'some rude words', name: 'Joker', note: 'rude note' })).body;
  await mine.until(() => mine.songs().has(song.id));
  await new Promise((done) => setTimeout(done, 400));
  assert.equal(theirs.songs().has(song.id), false);
  assert.equal(wall.songs().has(song.id), false);
  assert.equal((await stranger.post(`/api/p/${p.code}/songs/${song.id}/vote`, { on: true })).status, 404);

  await (await app.dj(p)).post(`/api/dj/${p.code}/songs/${song.id}`, { action: 'next' });
  await theirs.until(() => theirs.songs().get(song.id)?.status === 'next');
  await wall.until(() => wall.songs().get(song.id)?.by === 'Joker');
  assert.ok(!JSON.stringify(theirs.messages).includes('Joker'), 'names never reach other phones');
  await Promise.all([mine.close(), theirs.close(), wall.close()]);
});

test('once a typed song is lined up, everyone can vote for it', async () => {
  const p = await app.party();
  const { song } = (await app.browser().post(`/api/p/${p.code}/songs`, { text: 'my cousin’s song' })).body;
  const voter = app.browser();
  const vote = () => voter.post(`/api/p/${p.code}/songs/${song.id}/vote`, { on: true });
  const dj = await app.dj(p);
  await dj.post(`/api/dj/${p.code}/songs/${song.id}`, { action: 'next' });
  assert.equal((await vote()).status, 200);
  await dj.post(`/api/dj/${p.code}/songs/${song.id}`, { action: 'skip' });
  assert.equal((await vote()).status, 404);
});

test('a video’s own title and picture stay private until the DJ picks it', async (t) => {
  const real = globalThis.fetch;
  const video = { title: 'Something nobody should read on a wall', author_name: 'Some channel' };
  t.mock.method(globalThis, 'fetch', (url: string | URL | Request, init?: RequestInit) =>
    String(url).startsWith('https://www.youtube.com/oembed') ? Promise.resolve(Response.json(video)) : real(url, init),
  );
  const p = await app.party('x', { cooldownMin: 0 });
  const wall = await app.browser().live<ScreenSong>(`/api/p/${p.code}/screen`);
  const phone = await app.browser().live(`/api/p/${p.code}/live`);
  const guest = app.browser();
  const { song } = (await guest.post(`/api/p/${p.code}/songs`, { link: 'https://youtu.be/dQw4w9WgXcQ' })).body;
  assert.equal(song.title, video.title);
  // A song from the catalog arrives after it, so the video would have been here by now.
  const known = (await guest.post(`/api/p/${p.code}/songs`, TAMALLY)).body.song.id;
  await Promise.all([wall, phone].map((line) => line.until(() => line.songs().has(known))));
  assert.deepEqual([wall.songs().has(song.id), phone.songs().has(song.id)], [false, false]);
  await (await app.dj(p)).post(`/api/dj/${p.code}/songs/${song.id}`, { action: 'next' });
  await wall.until(() => wall.songs().get(song.id)?.title === video.title);
  await Promise.all([wall.close(), phone.close()]);
});

test('names and dedications reach the big screen only once the DJ picks the song', async () => {
  const p = await app.party();
  const wall = await app.browser().live<ScreenSong>(`/api/p/${p.code}/screen`);
  const { song } = (await app.browser().post(`/api/p/${p.code}/songs`, { ...TAMALLY, name: 'Maya', note: 'لأحلى شلة' })).body;
  const waiting = await wall.until(() => wall.songs().get(song.id));
  assert.deepEqual([waiting.by, waiting.note], ['', '']);
  await (await app.dj(p)).post(`/api/dj/${p.code}/songs/${song.id}`, { action: 'play' });
  const playing = await wall.until(() => (wall.songs().get(song.id)?.status === 'playing' ? wall.songs().get(song.id) : undefined));
  assert.deepEqual([playing.by, playing.note, playing.more], ['Maya', 'لأحلى شلة', 0]);
  await wall.close();
});

test('the big screen keeps the words the DJ read when picking the song', async () => {
  const p = await app.party('x', { cooldownMin: 0 });
  const [maya, joker] = [app.browser(), app.browser()];
  const dj = await app.dj(p);
  const desk = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  const wall = await app.browser().live<ScreenSong>(`/api/p/${p.code}/screen`);
  const { song } = (await maya.post(`/api/p/${p.code}/songs`, { ...TAMALLY, name: 'Maya', note: 'for Dana' })).body;
  const press = (action: string) => dj.post(`/api/dj/${p.code}/songs/${song.id}`, { action });
  const words = (line: typeof desk | typeof wall) => {
    const row = line.songs().get(song.id);
    return [row?.by, row?.note, row?.more];
  };
  await press('next');
  await wall.until(() => wall.songs().get(song.id)?.by);

  // A new name, a new dedication, and somebody else's first one.
  await maya.post(`/api/p/${p.code}/songs`, { ...TAMALLY, name: 'Rude name', note: 'rude note' });
  await joker.post(`/api/p/${p.code}/songs`, { ...TAMALLY, name: 'Rude friend', note: 'rude too' });
  await press('play');
  await wall.until(() => wall.songs().get(song.id)?.status === 'playing' && wall.songs().get(song.id)?.more === 1);
  assert.deepEqual(words(wall), ['Maya', 'for Dana', 1]);
  await desk.until(() => desk.songs().get(song.id)?.status === 'playing');
  assert.deepEqual(words(desk), words(wall), 'the DJ reads what the room reads');
  assert.ok(!/rude/i.test(JSON.stringify(wall.messages)));

  // Muting her takes her words off, and nobody else's unread ones move up.
  await dj.post(`/api/dj/${p.code}/guests/${desk.songs().get(song.id)?.askers[0]?.guestId}/mute`, { on: true });
  await wall.until(() => wall.songs().get(song.id)?.by === '');
  assert.deepEqual(words(wall), ['', '', 0]);
  await Promise.all([desk.close(), wall.close()]);
});

test('whoever wrote the dedication can be muted, however many people want the song', async () => {
  const p = await app.party();
  const { song } = (await app.browser().post(`/api/p/${p.code}/songs`, TAMALLY)).body;
  for (let i = 0; i < 10; i++) await app.browser().post(`/api/p/${p.code}/songs/${song.id}/vote`, { on: true });
  await app.browser().post(`/api/p/${p.code}/songs`, { ...TAMALLY, name: 'Joker', note: 'rude note' });
  const dj = await app.dj(p);
  const desk = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  const row = await desk.until(() => desk.songs().get(song.id));
  assert.deepEqual([row.votes, row.note], [12, 'rude note']);
  const writer = row.askers.find((asker) => asker.name === 'Joker');
  assert.ok(writer);
  await dj.post(`/api/dj/${p.code}/guests/${writer.guestId}/mute`, { on: true });
  await desk.until(() => desk.songs().get(song.id)?.note === '');
  assert.ok(desk.songs().get(song.id)?.askers.some((asker) => asker.muted), 'and the DJ can still take that back');
  await desk.close();
});

test('one song plays at a time, and undo puts both songs back', async () => {
  const p = await app.party('x', { cooldownMin: 0 });
  const guest = app.browser();
  const a = (await guest.post(`/api/p/${p.code}/songs`, TAMALLY)).body.song.id;
  const b = (await guest.post(`/api/p/${p.code}/songs`, RICK)).body.song.id;
  const dj = await app.dj(p);
  const line = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  await line.until(() => line.songs().size === 2);
  const status = () => [line.songs().get(a)?.status, line.songs().get(b)?.status].join();
  await dj.post(`/api/dj/${p.code}/songs/${a}`, { action: 'play' });
  await line.until(() => status() === 'playing,new');
  await dj.post(`/api/dj/${p.code}/songs/${b}`, { action: 'play' });
  await line.until(() => status() === 'played,playing');
  await dj.post(`/api/dj/${p.code}/undo`);
  await line.until(() => status() === 'playing,new');
  await line.close();
});

test('undo takes back only the press it was meant for, and only once', async () => {
  const p = await app.party('x', { cooldownMin: 0 });
  const guest = app.browser();
  const a = (await guest.post(`/api/p/${p.code}/songs`, TAMALLY)).body.song.id;
  const b = (await guest.post(`/api/p/${p.code}/songs`, RICK)).body.song.id;
  const dj = await app.dj(p);
  const line = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  const status = () => [line.songs().get(a)?.status, line.songs().get(b)?.status].join();
  const press = (song: number, action: string) => dj.post(`/api/dj/${p.code}/songs/${song}`, { action });
  const undo = async (song: number) => (await dj.post(`/api/dj/${p.code}/undo`, { song })).status;
  assert.equal(await undo(a), 404, 'nothing was pressed yet');
  await press(a, 'next');
  await press(b, 'play');
  assert.equal(await undo(a), 404, 'the other song was pressed since');
  // The second half of a double click changes nothing, and must not use up the undo.
  await press(b, 'play');
  assert.equal(await undo(b), 200);
  await line.until(() => status() === 'next,new');
  assert.equal(await undo(b), 404);
  await line.close();
});

test('a song the DJ forgot about stops playing by itself', async () => {
  const p = await app.party('x', { cooldownMin: 0 });
  const guest = app.browser();
  const { song } = (await guest.post(`/api/p/${p.code}/songs`, TAMALLY)).body;
  const dj = await app.dj(p);
  await dj.post(`/api/dj/${p.code}/songs/${song.id}`, { action: 'play' });
  const line = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  await line.until(() => line.songs().get(song.id)?.status === 'playing');
  const startedAgo = (seconds: number) => app.db.prepare('UPDATE songs SET changed_at = ? WHERE id = ?').run(Date.now() - seconds * 1000, song.id);

  startedAgo(song.seconds + 4 * 60);
  await app.parties.sweep();
  await new Promise((done) => setTimeout(done, 300));
  assert.equal(line.songs().get(song.id)?.status, 'playing', 'a longer mix still counts');
  startedAgo(song.seconds + 6 * 60);
  await app.parties.sweep();
  const put = await line.until(() => line.songs().get(song.id)?.status === 'played' && line.songs().get(song.id));
  assert.ok(Math.abs(Date.now() - 6 * 60_000 - put.changedAt) < 5000, 'it ended when the song was over');
  assert.equal((await dj.post(`/api/dj/${p.code}/undo`, { song: song.id })).status, 404);
  assert.equal((await guest.post(`/api/p/${p.code}/songs`, TAMALLY)).body.merged, false, 'asking again is a new request');
  await line.close();
});

test('the DJ orders what comes next', async () => {
  const p = await app.party('x', { cooldownMin: 0 });
  const guest = app.browser();
  const ids: number[] = [];
  for (const text of ['one', 'two', 'three']) ids.push((await guest.post(`/api/p/${p.code}/songs`, { text })).body.song.id);
  const dj = await app.dj(p);
  await dj.post(`/api/dj/${p.code}/songs/${ids[0]}`, { action: 'next' });
  await dj.post(`/api/dj/${p.code}/songs/${ids[1]}`, { action: 'next' });
  await dj.post(`/api/dj/${p.code}/songs/${ids[2]}`, { action: 'first' });
  const line = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  await line.until(() => line.songs().size === 3);
  const order = [...line.songs().values()].sort((x, y) => x.order - y.order).map((s) => s.title);
  assert.deepEqual(order, ['three', 'one', 'two']);
  await line.close();
});

test('the DJ sees who asked, the tempo, words ready to paste, and an earlier play', async () => {
  const p = await app.party('x', { cooldownMin: 0 });
  const dj = await app.dj(p);
  const line = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  const guest = app.browser();
  const { song } = (await guest.post(`/api/p/${p.code}/songs`, { ...TAMALLY, name: 'Maya', note: 'for Dana' })).body;
  const seen = await line.until(() => (line.songs().get(song.id)?.bpm ? line.songs().get(song.id) : undefined));
  assert.equal(seen.bpm, 128);
  assert.equal(seen.search, 'Amr Diab Tamally Maak');
  assert.deepEqual([seen.by, seen.note, seen.askers[0]?.name, seen.playedBefore], ['Maya', 'for Dana', 'Maya', null]);
  await dj.post(`/api/dj/${p.code}/songs/${song.id}`, { action: 'play' });
  await dj.post(`/api/dj/${p.code}/songs/${song.id}`, { action: 'done' });
  const again = (await guest.post(`/api/p/${p.code}/songs`, TAMALLY)).body;
  assert.equal(again.merged, false);
  await line.until(() => line.songs().get(again.song.id)?.playedBefore);
  await line.close();
});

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

test('two requests sent at the same moment still count as two', async () => {
  const p = await app.party();
  const guest = app.browser();
  await guest.get(`/api/p/${p.code}`);
  const answers = await Promise.all([TAMALLY, RICK].map((song) => guest.post(`/api/p/${p.code}/songs`, song)));
  assert.deepEqual(answers.map((a) => a.status).sort(), [200, 429]);
});

test('one party cannot reach into another', async () => {
  const [mine, other] = [await app.party('mine'), await app.party('other')];
  const { song } = (await app.browser().post(`/api/p/${other.code}/songs`, TAMALLY)).body;
  const dj = await app.dj(mine);
  assert.equal((await dj.post(`/api/dj/${other.code}/songs/${song.id}`, { action: 'play' })).status, 401);
  assert.equal((await dj.post(`/api/dj/${mine.code}/songs/${song.id}`, { action: 'play' })).status, 404);
  assert.equal((await dj.get(`/api/dj/${other.code}/live`)).status, 401);
  assert.equal((await app.browser().post(`/api/dj/${mine.code}/login`, { key: 'guess' })).status, 401);
  assert.equal((await dj.get('/api/admin/parties')).status, 401);
  assert.equal((await dj.patch(`/api/admin/parties/${mine.id}`, { name: 'taken over' })).status, 401);
});

test('a new DJ link locks the old one out', async () => {
  const p = await app.party();
  const old = await app.dj(p);
  assert.equal((await old.get(`/api/dj/${p.code}`)).status, 200);
  const page = await old.live(`/api/dj/${p.code}/live`);
  const guest = await app.browser().live(`/api/p/${p.code}/live`);
  await app.admin.post(`/api/admin/parties/${p.id}/dj-key`);
  assert.equal((await old.get(`/api/dj/${p.code}`)).status, 401);

  // The page that was already open stops reading along. Guests notice nothing.
  await page.ended;
  await app.browser().post(`/api/p/${p.code}/songs`, { ...TAMALLY, note: 'a private word' });
  await guest.until((all) => all.some((m) => m.type === 'songs'));
  assert.ok(!JSON.stringify(page.messages).includes('a private word'));
  await guest.close();
});

test('an end time in the past is refused, and the files stay', async () => {
  const p = await app.party();
  const sent = await app.browser().put(upload(p.code, 'too-early', 'file=a.mp3&title=Still+Here'), fixture('plain.mp3'));
  assert.equal(sent.status, 200);
  const yesterday = Date.now() - 20 * 3_600_000;
  assert.equal((await app.admin.patch(`/api/admin/parties/${p.id}`, { endsAt: yesterday })).status, 400);
  assert.equal((await app.admin.post('/api/admin/parties', { name: 'x', endsAt: yesterday })).status, 400);
  const wrongYear = Date.now() + 400 * 24 * 3_600_000;
  assert.equal((await app.admin.patch(`/api/admin/parties/${p.id}`, { endsAt: wrongYear })).status, 400);
  await app.parties.sweep();
  assert.equal(app.parties.view(app.parties.byId(p.id)).ended, false);
  const dj = await app.dj(p);
  const line = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  await line.until((all) => all.some((m) => m.type === 'hello'));
  assert.ok([...line.songs().values()][0]?.file);
  await line.close();
});

test('wrong keys from the venue’s Wi-Fi never keep the DJ out', async () => {
  const p = await app.party();
  const prankster = app.browser();
  const tries = await Promise.all(Array.from({ length: 30 }, (_, i) => prankster.post(`/api/dj/${p.code}/login`, { key: `guess ${i}` })));
  assert.ok(tries.every((answer) => answer.status === 401));
  assert.equal((await prankster.get(`/api/dj/${p.code}`)).status, 401);
  assert.equal((await app.browser().post(`/api/dj/${p.code}/login`, { key: p.djKey })).status, 200);
});

test('the DJ can close requests, and mute one guest', async () => {
  const p = await app.party('x', { cooldownMin: 0 });
  const dj = await app.dj(p);
  const guest = app.browser();
  const { song } = (await guest.post(`/api/p/${p.code}/songs`, { ...TAMALLY, name: 'Joker' })).body;
  await dj.post(`/api/dj/${p.code}/settings`, { open: false });
  assert.equal((await guest.post(`/api/p/${p.code}/songs`, RICK)).body.error, 'closed');
  await dj.post(`/api/dj/${p.code}/settings`, { open: true });
  const line = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  const asker = (await line.until(() => line.songs().get(song.id))).askers[0];
  await dj.post(`/api/dj/${p.code}/guests/${asker?.guestId}/mute`, { on: true });
  assert.equal((await guest.post(`/api/p/${p.code}/songs`, RICK)).body.error, 'muted');
  assert.equal((await app.browser().post(`/api/p/${p.code}/songs`, RICK)).status, 200);
  await line.close();
});

test('ending the party stops requests and deletes the files', async () => {
  const p = await app.party();
  const guest = app.browser();
  await guest.put(upload(p.code, 'ending', 'file=a.mp3'), fixture('plain.mp3'));
  const stored = () => app.db.prepare('SELECT count(*) AS n FROM files WHERE party_id = ?').get(p.id) as { n: number };
  assert.equal(stored().n, 1);
  const files = readdirSync(app.config.uploadDir).length;
  await app.admin.post(`/api/admin/parties/${p.id}/end`);
  assert.equal(stored().n, 0);
  assert.equal(readdirSync(app.config.uploadDir).length, files - 1);
  const late = await app.browser().post(`/api/p/${p.code}/songs`, TAMALLY);
  assert.deepEqual([late.status, late.body.error], [410, 'ended']);
});

test('the DJ can go on for an hour more, even after the time is up', async () => {
  const p = await app.party();
  const HOUR = 3_600_000;
  const dj = await app.dj(p);
  const guest = app.browser();
  const end = () => app.parties.byId(p.id).ends_at;
  const planned = end();
  assert.equal((await dj.post(`/api/dj/${p.code}/settings`, { longer: true })).status, 200);
  assert.equal(end(), planned + HOUR);
  app.db.prepare('UPDATE parties SET ends_at = ? WHERE id = ?').run(Date.now() - 3 * HOUR, p.id);
  assert.equal((await guest.post(`/api/p/${p.code}/songs`, TAMALLY)).status, 410);
  await dj.post(`/api/dj/${p.code}/settings`, { longer: true });
  assert.ok(Math.abs(end() - Date.now() - HOUR) < 5000, 'an hour from now, not from the end that has passed');
  assert.equal((await guest.post(`/api/p/${p.code}/songs`, TAMALLY)).status, 200);
});

test('phones hear about it when the time is up', async () => {
  const p = await app.party();
  const line = await app.browser().live(`/api/p/${p.code}/live`);
  await line.until((all) => all.some((m) => m.type === 'hello'));
  await app.admin.patch(`/api/admin/parties/${p.id}`, { endsAt: Date.now() + 300 });
  await line.until((all) => all.some((m) => m.type === 'party' && !m.party.ended));
  await new Promise((done) => setTimeout(done, 350));
  await app.parties.sweep();
  await line.until((all) => all.some((m) => m.type === 'party' && m.party.ended));
  await line.close();
});

test('a song still on its way when requests stop is refused, and leaves no file behind', async () => {
  const p = await app.party();
  const before = readdirSync(app.config.uploadDir).length;
  const song = fixture('plain.mp3');
  const half = song.length >> 1;
  const body = new ReadableStream<Uint8Array>({
    async start(phone) {
      phone.enqueue(song.slice(0, half));
      await new Promise((done) => setTimeout(done, 150));
      await app.admin.patch(`/api/admin/parties/${p.id}`, { open: false });
      phone.enqueue(song.slice(half));
      phone.close();
    },
  });
  const init = { method: 'PUT', body, duplex: 'half' } as RequestInit;
  const response = await fetch(app.url + upload(p.code, 'too-late', 'file=a.mp3'), init);
  assert.deepEqual([response.status, await response.json()], [409, { error: 'closed' }]);
  assert.equal(readdirSync(app.config.uploadDir).length, before);
});

test('leftover uploads are cleared, and songs on the list are kept', async () => {
  const p = await app.party();
  await app.browser().put(upload(p.code, 'keep-me', 'file=a.mp3'), fixture('plain.mp3'));
  const { stored } = app.db.prepare('SELECT stored FROM files WHERE party_id = ?').get(p.id) as { stored: string };
  const kept = join(app.config.uploadDir, stored);
  const leftover = join(app.config.uploadDir, 'cut-off.part');
  writeFileSync(leftover, 'half a song');
  const longAgo = new Date(Date.now() - 2 * 3_600_000);
  for (const path of [kept, leftover]) utimesSync(path, longAgo, longAgo);
  await app.parties.sweep();
  assert.deepEqual([existsSync(kept), existsSync(leftover)], [true, false]);
});

test('buttons work behind a proxy that hides the site’s name', async (t) => {
  const online = await startApp({ publicUrl: 'https://dj.example.com', trustProxy: true });
  t.after(online.stop);
  const p = await online.party();
  const from = (origin: string, extra = {}) => online.browser().post(`/api/p/${p.code}/songs`, { text: `${origin}` }, { origin, ...extra });
  assert.equal((await from('https://dj.example.com')).status, 200);
  assert.equal((await from('https://other.example', { 'x-forwarded-host': 'other.example' })).status, 200);
  assert.equal((await from('https://evil.example')).status, 403);
});

test('taps from the phones reach the DJ and the screen added up', async () => {
  const p = await app.party();
  const wall = await app.browser().live(`/api/p/${p.code}/screen`);
  await Promise.all([app.browser(), app.browser()].map((b) => b.post(`/api/p/${p.code}/react`, { counts: [3, 0, 1, 999] })));
  const message = await wall.until((m) => m.find((x) => x.type === 'react'));
  assert.ok(message.type === 'react');
  assert.deepEqual(message.counts, [6, 0, 2, 24]);
  await wall.close();
});

test('requests from another website, bad input and strange paths are refused', async () => {
  const p = await app.party();
  const guest = app.browser();
  assert.equal((await guest.post(`/api/p/${p.code}/songs`, TAMALLY, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await guest.post(`/api/p/${p.code}/songs`, { pick: { source: 'deezer', id: '1/../2' } })).status, 404);
  assert.equal((await guest.post(`/api/p/${p.code}/songs`, {})).status, 400);
  assert.equal((await guest.raw('POST', `/api/p/${p.code}/songs`, '[1]', { 'content-type': 'application/json' })).status, 400);
  assert.equal((await guest.post(`/api/p/${p.code}/songs`, { text: 'x'.repeat(40_000) })).status, 413);
  assert.equal((await guest.get('/api/p/NOPE')).status, 404);
  assert.equal((await guest.get('/api/nothing')).status, 404);
  const odd = await guest.get('/..%2f..%2fserver%2fmain.ts');
  assert.ok(!Buffer.from(odd.body).toString().includes('createApp'));
});

test('a new admin password signs the old browsers out', async (t) => {
  const first = await startApp();
  const others: typeof first[] = [];
  // The others live in the first one's folder, so that one goes last.
  t.after(async () => {
    for (const one of [...others, first]) await one.stop();
  });
  assert.equal((await first.admin.get('/api/admin/parties')).status, 200);
  const cookie = (await first.browser().post('/api/admin/login', { password: PASSWORD })).headers.getSetCookie()[0]?.split(';')[0] ?? '';
  const ask = async (url: string) => (await fetch(`${url}/api/admin/parties`, { headers: { cookie } })).status;
  const files = { dataDir: first.dir, uploadDir: first.config.uploadDir };
  others.push(await startApp(files), await startApp(files, 'a new one'));
  assert.deepEqual(await Promise.all([first, ...others].map((one) => ask(one.url))), [200, 200, 401]);
  assert.ok(!cookie.includes(PASSWORD));
});

test('guessing the admin password gets slower', async () => {
  const guesser = app.browser();
  const tries = [];
  for (let i = 0; i < 12; i++) tries.push((await guesser.post('/api/admin/login', { password: `guess ${i}` })).status);
  assert.ok(tries.includes(401) && tries.at(-1) === 429, tries.join());
});

test('someone guessing on the same Wi-Fi does not lock the owner out', async (t) => {
  const venue = await startApp();
  t.after(venue.stop);
  await venue.admin.post('/api/admin/logout');
  const guest = venue.browser();
  for (let i = 0; i < 12; i++) await guest.post('/api/admin/login', { password: `guess ${i}` });
  assert.equal((await venue.browser().post('/api/admin/login', { password: PASSWORD })).status, 429, 'a browser nobody knows waits');
  assert.equal((await venue.admin.get('/api/admin/parties')).status, 401, 'being known opens nothing');
  assert.equal((await venue.admin.post('/api/admin/login', { password: PASSWORD })).status, 200);
  const tries = [];
  for (let i = 0; i < 12; i++) tries.push((await venue.admin.post('/api/admin/login', { password: `guess ${i}` })).status);
  assert.equal(tries.at(-1), 429, 'and a known browser cannot guess for ever either');
});

test('the big screen is not counted as a guest', async () => {
  const p = await app.party();
  const tv = app.browser();
  assert.equal((await tv.get(`/api/p/${p.code}/exists`)).status, 200);
  assert.equal((await tv.get('/api/p/NOPE9/exists')).status, 404);
  const line = await tv.live(`/api/p/${p.code}/screen`);
  await line.until((m) => m[0]);
  await line.close();
  const list = (await app.admin.get('/api/admin/parties')).body.parties;
  assert.equal(list.find((one: { id: number }) => one.id === p.id).guests, 0);
});

const CARD = { design: 'birthday', to: 'Maya', text: 'كل سنة وإنت بخير', from: 'Karim' };

test('a card reaches the big screen only after the DJ says yes, and its writer hears about it', async () => {
  const p = await app.party();
  const [writer, stranger] = [app.browser(), app.browser()];
  await writer.get(`/api/p/${p.code}`);
  const mine = await writer.live(`/api/p/${p.code}/live`);
  const theirs = await stranger.live(`/api/p/${p.code}/live`);
  const wall = await app.browser().live(`/api/p/${p.code}/screen`);
  await wall.until((m) => m[0]);
  const { card } = (await writer.post(`/api/p/${p.code}/cards`, CARD)).body;
  const dj = await app.dj(p);
  const desk = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  const hello = await desk.until((m) => m[0]?.type === 'hello' && m[0]);
  assert.deepEqual([hello.cards.length, hello.cards[0]?.text, hello.cards[0]?.writer?.muted], [1, CARD.text, false]);
  await new Promise((done) => setTimeout(done, 300));
  assert.ok(!JSON.stringify(wall.messages).includes(CARD.text), 'the screen waits for the DJ');

  assert.deepEqual((await dj.post(`/api/dj/${p.code}/cards/${card.id}`, { action: 'show' })).body, { screens: 1 });
  const shown = await wall.until((m) => m.find((x) => x.type === 'card'));
  assert.ok(shown.type === 'card' && shown.card?.text === CARD.text && !shown.card.writer);
  await mine.until((m) => m.some((x) => x.type === 'cards' && x.up[0]?.status === 'shown'));
  await dj.post(`/api/dj/${p.code}/cards/clear`);
  await wall.until((m) => m.some((x) => x.type === 'card' && x.card === null));
  assert.ok(!JSON.stringify(theirs.messages).includes(CARD.text), 'other phones never get it');
  await Promise.all([mine.close(), theirs.close(), wall.close(), desk.close()]);
});

test('with no big screen open a card keeps waiting', async () => {
  const p = await app.party();
  const { card } = (await app.browser().post(`/api/p/${p.code}/cards`, CARD)).body;
  const dj = await app.dj(p);
  assert.deepEqual((await dj.post(`/api/dj/${p.code}/cards/${card.id}`, { action: 'show' })).body, { screens: 0 });
  const desk = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  assert.equal((await desk.until((m) => m[0]?.type === 'hello' && m[0])).cards[0]?.status, 'new');
  await desk.close();
});

test('one card per guest waits at a time, and only its writer can take it back', async () => {
  const p = await app.party();
  const [writer, other] = [app.browser(), app.browser()];
  const { card } = (await writer.post(`/api/p/${p.code}/cards`, CARD)).body;
  assert.equal((await writer.post(`/api/p/${p.code}/cards`, CARD)).body.error, 'card-waiting');
  assert.equal((await other.del(`/api/p/${p.code}/cards/${card.id}`)).status, 403);
  assert.equal((await writer.del(`/api/p/${p.code}/cards/${card.id}`)).status, 200);
  assert.equal((await writer.post(`/api/p/${p.code}/cards`, CARD)).status, 200);
});

test('bad cards, strangers, paused requests and muted phones are refused', async () => {
  const [p, q] = [await app.party(), await app.party()];
  const guest = app.browser();
  assert.equal((await guest.post(`/api/p/${p.code}/cards`, { ...CARD, design: 'nope' })).status, 400);
  assert.equal((await guest.post(`/api/p/${p.code}/cards`, { ...CARD, text: '  ' })).status, 400);
  const { card } = (await guest.post(`/api/p/${p.code}/cards`, { ...CARD, text: 'x'.repeat(300) })).body;
  assert.equal(card.text.length, 90);
  assert.equal((await guest.post(`/api/dj/${p.code}/cards/${card.id}`, { action: 'show' })).status, 401);
  assert.equal((await (await app.dj(q)).post(`/api/dj/${q.code}/cards/${card.id}`, { action: 'show' })).status, 404);
  const dj = await app.dj(p);
  await dj.post(`/api/dj/${p.code}/settings`, { open: false });
  assert.equal((await app.browser().post(`/api/p/${p.code}/cards`, CARD)).body.error, 'closed');
  await dj.post(`/api/dj/${p.code}/settings`, { open: true });
  const desk = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  const writer = (await desk.until((m) => m[0]?.type === 'hello' && m[0])).cards[0]?.writer;
  await dj.post(`/api/dj/${p.code}/guests/${writer?.guestId}/mute`, { on: true });
  await desk.until((m) => m.some((x) => x.type === 'cards' && x.up[0]?.writer?.muted));
  await desk.close();
  assert.equal((await guest.post(`/api/p/${p.code}/cards`, CARD)).body.error, 'muted');
});
