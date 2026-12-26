import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import type { DjSong, Push } from '../shared/types.ts';
import { startApp, type Browser } from './helpers.ts';

// What a phone's own browser does with a message. The library that locks them comes with it.
const ece = createRequire(createRequire(import.meta.url).resolve('web-push'))('http_ece') as { decrypt: (body: Buffer, how: object) => Buffer };

type Arrived = { to: string; push: Push };
const DELAY = 60;
const settle = () => new Promise((done) => setTimeout(done, DELAY * 4));

const boxes = new Map<string, { privateKey: ReturnType<typeof createECDH>; authSecret: Buffer }>();
const arrived: Arrived[] = [];
const answers = new Map<string, number>();
const service = createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on('data', (chunk) => chunks.push(chunk));
  request.on('end', () => {
    const to = request.url?.slice(1) ?? '';
    const box = boxes.get(to);
    if (box) arrived.push({ to, push: JSON.parse(ece.decrypt(Buffer.concat(chunks), { version: 'aes128gcm', ...box }).toString()) });
    assert.match(request.headers.authorization ?? '', /^vapid t=/);
    response.writeHead(answers.get(to) ?? 201).end();
  });
});

let app: Awaited<ReturnType<typeof startApp>>;
let url = '';
before(async () => {
  await new Promise<void>((done) => service.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${(service.address() as AddressInfo).port}/`;
  app = await startApp({ pushUrl: url, pushDelayMs: DELAY });
});
after(async () => {
  await app.stop();
  service.close();
});

const phone = (name: string, lang = 'ar') => {
  const privateKey = createECDH('prime256v1');
  const p256dh = privateKey.generateKeys('base64url');
  const authSecret = randomBytes(16);
  boxes.set(name, { privateKey, authSecret });
  return { endpoint: url + name, keys: { p256dh, auth: authSecret.toString('base64url') }, lang };
};
const heardBy = (name: string) => arrived.filter((one) => one.to === name).map((one) => one.push);
const askFor = async (guest: Browser, code: string, text: string): Promise<number> => (await guest.post(`/api/p/${code}/songs`, { text })).body.song.id;

test('a guest hears that the song is coming and that it plays, in their own language', async () => {
  const p = await app.party();
  const [asker, voter, muted, quiet] = [app.browser(), app.browser(), app.browser(), app.browser()];
  await asker.post(`/api/p/${p.code}/phone`, phone('asker', 'en'));
  await voter.post(`/api/p/${p.code}/phone`, phone('voter'));
  await muted.post(`/api/p/${p.code}/phone`, phone('muted'));
  await quiet.post(`/api/p/${p.code}/phone`, phone('quiet'));
  const song = await askFor(asker, p.code, 'Tamally Maak');
  for (const one of [voter, muted]) await askFor(one, p.code, 'Tamally Maak');
  const dj = await app.dj(p);
  const desk = await dj.live<DjSong>(`/api/dj/${p.code}/live`);
  const { askers } = (await desk.until((m) => m[0]?.type === 'hello' && m[0].songs[0])) as DjSong;
  app.db.prepare('UPDATE guests SET muted = 1 WHERE id = (SELECT max(guest_id) FROM votes WHERE song_id = ?)').run(song);
  assert.ok(askers.length);

  const press = (action: string) => dj.post(`/api/dj/${p.code}/songs/${song}`, { action });
  await press('next');
  await settle();
  assert.deepEqual(heardBy('asker'), [{ kind: 'next', code: p.code, party: 'سهرة رأس السنة', song: 'Tamally Maak', tag: `song-${song}`, lang: 'en' }]);
  assert.deepEqual(heardBy('voter').map((push) => [push.kind, push.lang]), [['next', 'ar']]);
  await press('first');
  await settle();
  assert.equal(heardBy('asker').length, 1, 'moving it up says nothing new');
  await press('play');
  await settle();
  assert.deepEqual(heardBy('asker').map((push) => push.kind), ['next', 'playing']);
  assert.deepEqual([...heardBy('muted'), ...heardBy('quiet')], []);
  await desk.close();
});

test('a press the DJ takes back never buzzes', async () => {
  const p = await app.party();
  const guest = app.browser();
  await guest.post(`/api/p/${p.code}/phone`, phone('undo'));
  const song = await askFor(guest, p.code, 'Wrong row');
  const dj = await app.dj(p);
  await dj.post(`/api/dj/${p.code}/songs/${song}`, { action: 'play' });
  await dj.post(`/api/dj/${p.code}/undo`, { song });
  await settle();
  assert.deepEqual(heardBy('undo'), []);
  await dj.post(`/api/dj/${p.code}/songs/${song}`, { action: 'ask-file' });
  await settle();
  assert.deepEqual(heardBy('undo').map((push) => push.kind), ['needs-file']);
});

test('a phone hears about its card and about the recap, and is then forgotten', async () => {
  const p = await app.party('Night', { recap: true });
  const guest = app.browser();
  await guest.post(`/api/p/${p.code}/phone`, phone('card'));
  const { card } = (await guest.post(`/api/p/${p.code}/cards`, { design: 'love', text: 'hi' })).body;
  const wall = await app.browser().live(`/api/p/${p.code}/screen`);
  await wall.until((m) => m[0]);
  await (await app.dj(p)).post(`/api/dj/${p.code}/cards/${card.id}`, { action: 'show' });
  await app.admin.post(`/api/admin/parties/${p.id}/end`);
  await settle();
  assert.deepEqual(heardBy('card').map((push) => push.kind).sort(), ['card', 'recap']);
  assert.deepEqual(app.parties.battles.current(p.id), null);
  assert.equal(app.db.prepare('SELECT count(*) AS n FROM phones WHERE guest_id IN (SELECT id FROM guests WHERE party_id = ?)').get(p.id)?.n, 0);
  assert.equal((await guest.post(`/api/p/${p.code}/phone`, phone('late'))).body.error, 'ended');
  await wall.close();
});

test('a phone that removed the app is dropped, and one that says no is left alone', async () => {
  const p = await app.party('Gone', { cooldownMin: 0 });
  const [gone, off] = [app.browser(), app.browser()];
  answers.set('gone', 410);
  await gone.post(`/api/p/${p.code}/phone`, phone('gone'));
  await off.post(`/api/p/${p.code}/phone`, phone('off'));
  await off.del(`/api/p/${p.code}/phone`);
  const dj = await app.dj(p);
  for (const guest of [gone, off]) await dj.post(`/api/dj/${p.code}/songs/${await askFor(guest, p.code, `Song ${Math.random()}`)}`, { action: 'next' });
  await settle();
  assert.deepEqual([heardBy('gone').length, heardBy('off').length], [1, 0]);
  await dj.post(`/api/dj/${p.code}/songs/${await askFor(gone, p.code, 'Another')}`, { action: 'next' });
  await settle();
  assert.equal(heardBy('gone').length, 1);
});

test('only real push services can be written to', async () => {
  const p = await app.party();
  const guest = app.browser();
  const good = phone('x');
  const tell = async (change: object) => (await guest.post(`/api/p/${p.code}/phone`, { ...good, ...change })).status;
  for (const endpoint of [
    'http://fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://127.0.0.1/x',
    'https://fcm.googleapis.com:8000/x', 'https://a@fcm.googleapis.com/x', 'file:///etc/passwd', 'https://evilpush.apple.com.x/', 7, undefined,
  ]) assert.equal(await tell({ endpoint }), 400, String(endpoint));
  assert.equal(await tell({ keys: { p256dh: 'AAAA', auth: good.keys.auth } }), 400);
  assert.equal(await tell({ keys: undefined }), 400);
  for (const endpoint of ['https://fcm.googleapis.com/fcm/send/x', 'https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) {
    assert.equal(await tell({ endpoint }), 200, endpoint);
  }
  await guest.del(`/api/p/${p.code}/phone`);
});

test('the app on the home screen goes on as the guest who installed it', async () => {
  const p = await app.party();
  const safari = app.browser();
  const song = await askFor(safari, p.code, 'Mine');
  const manifest = (await safari.get(`/api/p/${p.code}/app.webmanifest`)).body;
  assert.equal(manifest.display, 'standalone');
  const home = app.browser();
  const opened = await home.get(manifest.start_url);
  assert.deepEqual([opened.status, opened.headers.get('location')], [302, `/${p.code}`]);
  assert.equal((await home.get(`/api/p/${p.code}`)).body.me.mine[song], 'asked');

  const other = await app.party();
  const stranger = app.browser();
  for (const path of [manifest.start_url.replace(p.code, other.code), `/${p.code}?pass=pass.1-aaaaaaaaaaaaaaaaaaaaaaaa.9999999999999.x`]) {
    const answer = await stranger.get(path);
    assert.equal(answer.status, 302);
    assert.deepEqual(answer.headers.getSetCookie(), []);
  }
  const fresh = (await stranger.get(`/api/p/${p.code}/app.webmanifest`)).body;
  assert.equal(fresh.start_url, `/${p.code}`);
});
