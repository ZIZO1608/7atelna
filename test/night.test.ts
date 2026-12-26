import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { BATTLE_SECONDS, type DjSong, type Party, type ScreenSong } from '../shared/types.ts';
import { startApp } from './helpers.ts';

/** Everything around the songs: the party's own code, sponsors, countdown, words on the screen, battles, the recap. */

let app: Awaited<ReturnType<typeof startApp>>;
before(async () => (app = await startApp()));
after(() => app.stop());

const make = (body: Record<string, unknown>) => app.admin.post('/api/admin/parties', { name: 'A party', ...body });
const seen = async (code: string): Promise<Party> => (await app.browser().get(`/api/p/${code}`)).body.party;
const askFor = async (code: string, text: string) => {
  const guest = app.browser();
  const { song } = (await guest.post(`/api/p/${code}/songs`, { text })).body;
  return { guest, song: song.id as number };
};

test('a party can have a code of its own, in big or small letters', async () => {
  assert.equal((await make({ code: 'NYE2027' })).status, 200);
  assert.equal((await seen('nye2027')).code, 'NYE2027');
  assert.equal((await make({ code: 'nye2027' })).body.error, 'code-taken');
  for (const code of ['admin', 'DJ', 'Screen', 'ab', 'x'.repeat(25), 'سهرة', 'a b c', '-abc', 'a/b', '<b>']) {
    assert.equal((await make({ code })).body.error, 'bad-code', code);
  }
  assert.match((await seen((await app.party()).code)).code, /^\w{5}$/);
});

test('sponsors are kept in order, and a bad one refuses the whole party', async () => {
  const sponsors = [{ name: 'Cafe', line: 'Free tea', url: 'cafe.example' }, { name: '  ', line: 'nobody' }, { name: 'Bakery' }];
  await make({ code: 'SPON', sponsors });
  assert.deepEqual((await seen('SPON')).sponsors, [
    { name: 'Cafe', line: 'Free tea', url: 'https://cafe.example/', logo: '' },
    { name: 'Bakery', line: '', url: '', logo: '' },
  ]);
  const { id } = (await app.admin.get('/api/admin/parties')).body.parties.find((p: Party) => p.code === 'SPON');
  await app.admin.patch(`/api/admin/parties/${id}`, { name: 'Renamed' });
  assert.equal((await seen('SPON')).sponsors.length, 2, 'a change elsewhere leaves them alone');
  await app.admin.patch(`/api/admin/parties/${id}`, { sponsors: [] });
  assert.deepEqual((await seen('SPON')).sponsors, []);

  assert.equal((await make({ code: 'SPON2', sponsors: [{ name: 'x', url: 'javascript:alert(1)' }] })).status, 400);
  assert.equal((await make({ code: 'SPON2', sponsors: Array.from({ length: 9 }, () => ({ name: 'x' })) })).status, 400);
  assert.equal((await app.browser().get('/api/p/SPON2')).status, 404, 'half a party is not left behind');
});

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('a sponsor has a logo, and only real pictures from the owner are taken', async () => {
  const { logo } = (await app.admin.raw('POST', '/api/admin/logos', PNG)).body;
  assert.equal((await make({ code: 'LOGO', sponsors: [{ name: 'Cafe', url: '@cafe.yasmin', logo }] })).status, 200);
  assert.deepEqual((await seen('LOGO')).sponsors, [{ name: 'Cafe', line: '', url: 'https://www.instagram.com/cafe.yasmin/', logo }]);
  const picture = await app.browser().get(`/logos/${logo}`);
  assert.equal(picture.headers.get('content-type'), 'image/png');
  assert.equal(picture.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(picture.body), PNG);

  assert.equal((await app.browser().raw('POST', '/api/admin/logos', PNG)).status, 401);
  assert.equal((await app.admin.raw('POST', '/api/admin/logos', '<svg onload="alert(1)"/>')).status, 400);
  assert.equal((await app.admin.raw('POST', '/api/admin/logos', Buffer.concat([PNG, Buffer.alloc(1_000_000)]))).status, 413);
  assert.equal((await make({ sponsors: [{ name: 'Cafe', logo: '../../etc/passwd' }] })).status, 400);
  assert.equal((await app.browser().get('/logos/nothing')).status, 404);
});

test('during a break nobody asks for a new song, and voting goes on', async () => {
  const p = await app.party();
  const dj = await app.dj(p);
  const { song } = await askFor(p.code, 'Before the break');
  // Others see a typed song only once the DJ has picked it.
  await dj.post(`/api/dj/${p.code}/songs/${song}`, { action: 'next' });
  const phone = await app.browser().live(`/api/p/${p.code}/live`);
  const before = Date.now();
  assert.equal((await dj.post(`/api/dj/${p.code}/break`, { minutes: 10 })).status, 200);
  const told = await phone.until((m) => m.find((x) => x.type === 'party' && x.party.backAt));
  const backAt = told.type === 'party' ? told.party.backAt : null;
  assert.ok(backAt && backAt >= before + 600_000 && backAt <= Date.now() + 600_000);

  const guest = app.browser();
  const refused = await guest.post(`/api/p/${p.code}/songs`, { text: 'Too early' });
  assert.deepEqual([refused.status, refused.body], [409, { error: 'break', retryAt: backAt }]);
  assert.equal((await guest.post(`/api/p/${p.code}/songs/${song}/vote`, { on: true })).status, 200);

  await dj.post(`/api/dj/${p.code}/break`, { minutes: 0 });
  assert.equal((await seen(p.code)).backAt, null);
  assert.equal((await guest.post(`/api/p/${p.code}/songs`, { text: 'Now it works' })).status, 200);
});

test('a break ends by itself, and only a party with the tick has one', async () => {
  const p = await app.party();
  const dj = await app.dj(p);
  await dj.post(`/api/dj/${p.code}/break`, { minutes: 0.005 });
  assert.equal((await app.browser().post(`/api/p/${p.code}/songs`, { text: 'During it' })).body.error, 'break');
  await new Promise((done) => setTimeout(done, 350));
  assert.equal((await app.browser().post(`/api/p/${p.code}/songs`, { text: 'After it' })).status, 200);

  for (const minutes of [-1, 121, '5', null]) assert.equal((await dj.post(`/api/dj/${p.code}/break`, { minutes })).status, 400);
  assert.equal((await app.browser().post(`/api/dj/${p.code}/break`, { minutes: 5 })).status, 401);

  await dj.post(`/api/dj/${p.code}/break`, { minutes: 5 });
  const { id } = (await app.admin.get('/api/admin/parties')).body.parties.find((one: Party) => one.code === p.code);
  await app.admin.patch(`/api/admin/parties/${id}`, { breaks: false });
  assert.equal((await seen(p.code)).backAt, null, 'taking the tick away ends the break');
  assert.equal((await dj.post(`/api/dj/${p.code}/break`, { minutes: 5 })).status, 403);
});

test('the DJ sets, moves and stops the countdown, and every page hears it', async () => {
  const p = await app.party();
  const dj = await app.dj(p);
  const phone = await app.browser().live(`/api/p/${p.code}/live`);
  const at = Date.now() + 3_600_000;
  assert.equal((await dj.post(`/api/dj/${p.code}/countdown`, { at, kind: 'newyear' })).status, 200);
  const told = await phone.until((m) => m.find((x) => x.type === 'party' && x.party.countdown));
  assert.deepEqual(told.type === 'party' && told.party.countdown, { at, kind: 'newyear', text: '' });

  const before = Date.now();
  await dj.post(`/api/dj/${p.code}/countdown`, { seconds: 60, kind: 'nonsense', text: 'Cake!' });
  const now = (await seen(p.code)).countdown;
  assert.ok(now && now.at >= before + 60_000 && now.at <= Date.now() + 60_000);
  assert.deepEqual([now.kind, now.text], ['party', 'Cake!']);

  for (const bad of [{ at: before - 1 }, { at: 'soon' }, { seconds: 1 }, { seconds: 1e9 }]) assert.equal((await dj.post(`/api/dj/${p.code}/countdown`, bad)).status, 400);
  assert.equal((await app.browser().post(`/api/dj/${p.code}/countdown`, { seconds: 60 })).status, 401);
  await dj.post(`/api/dj/${p.code}/countdown`, {});
  assert.equal((await seen(p.code)).countdown, null);

  app.db.prepare('UPDATE parties SET countdown_at = ? WHERE id = ?').run(Date.now() - 61_000, p.id);
  assert.equal((await seen(p.code)).countdown, null, 'an old one is over');
  await phone.close();
});

test('the DJ’s words go to the big screens only', async () => {
  const p = await app.party();
  const dj = await app.dj(p);
  const say = (body: unknown) => dj.post(`/api/dj/${p.code}/say`, body);
  assert.deepEqual((await say({ kind: 'cake' })).body, { screens: 0 });
  const wall = await app.browser().live<ScreenSong>(`/api/p/${p.code}/screen`);
  const phone = await app.browser().live(`/api/p/${p.code}/live`);
  await wall.until((m) => m[0]);
  assert.deepEqual((await say({ kind: 'own', text: ` ${'x'.repeat(90)}` })).body, { screens: 1 });
  const got = await wall.until((m) => m.find((x) => x.type === 'say'));
  assert.deepEqual(got.type === 'say' && got.say, { kind: 'own', text: 'x'.repeat(60) });
  assert.equal((await say({ kind: 'own', text: ' ' })).status, 400);
  assert.equal((await say({ kind: 'nope' })).status, 400);
  assert.equal((await app.browser().post(`/api/dj/${p.code}/say`, { kind: 'cake' })).status, 401);
  assert.ok(!phone.messages.some((m) => m.type === 'say'));
  await Promise.all([wall.close(), phone.close()]);
});

test('a battle: one vote per phone, sides can change, and late votes do not count', async () => {
  const p = await app.party('Battle', { battles: true, cooldownMin: 0 });
  const [a, b] = [await askFor(p.code, 'Song A'), await askFor(p.code, 'Song B')];
  const dj = await app.dj(p);
  const wall = await app.browser().live<ScreenSong>(`/api/p/${p.code}/screen`);
  assert.equal((await dj.post(`/api/dj/${p.code}/battle`, { songs: [a.song, a.song] })).status, 400);
  assert.equal((await dj.post(`/api/dj/${p.code}/battle`, { songs: [a.song] })).status, 400);
  assert.equal((await dj.post(`/api/dj/${p.code}/battle`, { songs: [a.song, 999_999] })).status, 404);
  assert.equal((await dj.post(`/api/dj/${p.code}/battle`, { songs: [a.song, b.song] })).status, 200);
  assert.equal((await dj.post(`/api/dj/${p.code}/battle`, { songs: [a.song, b.song] })).status, 400, 'one at a time');

  const begun = await wall.until((m) => m.find((x) => x.type === 'battle'));
  assert.ok(begun.type === 'battle' && begun.battle);
  const { id, sides, endsAt } = begun.battle;
  assert.deepEqual(sides.map((side) => [side.title, side.votes]), [['Song A', 0], ['Song B', 0]]);
  assert.notEqual(sides[0].color, sides[1].color);
  assert.ok(Math.abs(endsAt - Date.now() - BATTLE_SECONDS * 1000) < 3000);

  const at = `/api/p/${p.code}/battle/${id}`;
  await Promise.all([a.guest.post(at, { side: 0 }), a.guest.post(at, { side: 0 }), b.guest.post(at, { side: 0 })]);
  await b.guest.post(at, { side: 1 });
  assert.equal((await b.guest.post(at, { side: 2 })).status, 400);
  const counted = await wall.until((m) => m.findLast((x) => x.type === 'battle' && x.battle?.sides[0].votes === 1 && x.battle.sides[1].votes === 1));
  assert.ok(counted.type === 'battle' && !('mine' in (counted.battle ?? {})), 'nobody is told who voted for what');
  const back = await b.guest.live(`/api/p/${p.code}/live`);
  const hello = await back.until((m) => m[0]);
  assert.equal(hello.type === 'hello' && hello.battle?.mine, 1, 'a phone that comes back still knows its side');

  // The guest gives up on the song in the middle of it. The battle goes on.
  await a.guest.del(`/api/p/${p.code}/songs/${a.song}`);
  assert.equal(app.parties.battles.current(p.id)?.sides[0].title, 'Song A');

  app.db.prepare('UPDATE battles SET ends_at = ? WHERE id = ?').run(Date.now() - 1, id);
  assert.equal((await a.guest.post(at, { side: 1 })).body.error, 'battle-over');
  await dj.del(`/api/dj/${p.code}/battle`);
  await wall.until((m) => m.at(-1)?.type === 'battle' && (m.at(-1) as { battle: unknown }).battle === null);
  assert.equal((await dj.del(`/api/dj/${p.code}/battle`)).status, 200, 'with none left there is nothing to do');
  await Promise.all([wall.close(), back.close()]);
});

test('battles belong to parties that ticked them, and to their own DJ and guests', async () => {
  const [plain, other] = [await app.party(), await app.party('Other', { battles: true })];
  const [a, b] = [await askFor(plain.code, 'A'), await askFor(plain.code, 'B')];
  assert.equal((await (await app.dj(plain)).post(`/api/dj/${plain.code}/battle`, { songs: [a.song, b.song] })).status, 403);
  assert.equal((await (await app.dj(other)).post(`/api/dj/${other.code}/battle`, { songs: [a.song, b.song] })).status, 404);
  assert.equal((await app.browser().post(`/api/dj/${other.code}/battle`, { songs: [a.song, b.song] })).status, 401);
  const [c, d] = [await askFor(other.code, 'C'), await askFor(other.code, 'D')];
  await (await app.dj(other)).post(`/api/dj/${other.code}/battle`, { songs: [c.song, d.song] });
  const id = app.parties.battles.current(other.id)?.id;
  assert.equal((await app.browser().post(`/api/p/${plain.code}/battle/${id}`, { side: 0 })).body.error, 'battle-over');
});

test('the recap shows what played and what was wanted, and only after a party that ticked it', async () => {
  const p = await app.party('Recap', { recap: true, cooldownMin: 0 });
  const dj = await app.dj(p);
  const [first, second, secret, skipped] = [await askFor(p.code, 'First'), await askFor(p.code, 'Second'), await askFor(p.code, 'Secret words'), await askFor(p.code, 'Skipped')];
  const press = (song: number, action: string) => dj.post(`/api/dj/${p.code}/songs/${song}`, { action });
  await press(first.song, 'play');
  await new Promise((done) => setTimeout(done, 5));
  await press(second.song, 'play');
  await press(skipped.song, 'skip');
  await app.browser().post(`/api/p/${p.code}/songs/${second.song}/vote`, { on: true });
  assert.equal((await app.browser().get(`/api/p/${p.code}/recap`)).status, 404, 'not while it is on');
  await app.admin.post(`/api/admin/parties/${p.id}/end`);
  const { body } = await app.browser().get(`/api/p/${p.code}/recap`);
  assert.deepEqual(body.played.map((s: DjSong) => s.title), ['First', 'Second']);
  assert.deepEqual(body.top.map((s: DjSong) => s.title), ['Second', 'First']);
  assert.deepEqual([body.requests, body.guests, body.votes], [2, 5, 3], 'everyone who took part counts as a guest');
  assert.ok(!JSON.stringify(body).includes('Secret') && secret.song);
  const plain = await app.party();
  await app.admin.post(`/api/admin/parties/${plain.id}/end`);
  assert.equal((await app.browser().get(`/api/p/${plain.code}/recap`)).status, 404);
});
