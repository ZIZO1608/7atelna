import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import type { HttpBindings } from '@hono/node-server';
import { RESPONSE_ALREADY_SENT } from '@hono/node-server/utils/response';
import { Hono, type Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import {
  LIMITS,
  REACTIONS,
  type AdminInfo,
  type AskBody,
  type AskResult,
  type CardAction,
  type CardWords,
  type DjAction,
  type ErrorCode,
  type Preview,
  type Track,
} from '../shared/types.ts';
import type { Config } from './config.ts';
import { Refusal } from './errors.ts';
import type { Hub, Role } from './hub.ts';
import { RateLimit } from './limits.ts';
import { log } from './log.ts';
import type { Catalog } from './music/catalog.ts';
import { findLink, readLink, youtubeIdOf } from './music/links.ts';
import type { FileRow, GuestRow, Parties, PartyRow } from './party.ts';
import type { Phones } from './phones.ts';
import type { Pages } from './pages.ts';
import { randomKey, sameText, sha256, type Signer } from './secrets.ts';
import { cleanText, splitTitle } from '../shared/text.ts';
import { receiveSong } from './uploads.ts';

type Env = { Bindings: HttpBindings };
type Ctx = Context<Env>;

export type Deps = {
  config: Config;
  adminPassword: string;
  parties: Parties;
  phones: Phones;
  hub: Hub;
  catalog: Catalog;
  signer: Signer;
  pages: Pages;
  healthy: () => boolean;
};

const DAY = 24 * 3_600_000;
const GUEST_COOKIE = '7atelna_guest';
const GUEST_TOKEN = /^[\w-]{20,64}$/;
const ADMIN_COOKIE = '7atelna_admin';
/** Stays after signing out. It opens nothing, it only says that this browser knew the password once. */
const KNOWN_COOKIE = '7atelna_known';
const DJ_ACTIONS = new Set<DjAction>(['next', 'first', 'play', 'done', 'skip', 'back', 'ask-file']);

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.dzcdn.net https://i.ytimg.com https://*.mzstatic.com https://*.spotifycdn.com https://i.scdn.co https://*.sndcdn.com",
    "media-src 'self' blob: https://*.dzcdn.net https://*.itunes.apple.com https://*.mzstatic.com",
    'frame-src https://www.youtube-nocookie.com',
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

export const createApp = (deps: Deps): Hono<Env> => {
  const { config, parties, phones, hub, catalog, signer, pages } = deps;
  const app = new Hono<Env>();

  const limits = {
    search: new RateLimit(40, 60_000),
    ask: new RateLimit(12, 60_000),
    link: new RateLimit(20, 60_000),
    upload: new RateLimit(6, 10 * 60_000),
    card: new RateLimit(6, 10 * 60_000),
    battle: new RateLimit(30, 60_000),
    phone: new RateLimit(20, 60_000),
    vote: new RateLimit(60, 60_000),
    react: new RateLimit(80, 20_000),
    login: new RateLimit(8, 10 * 60_000),
    // One address can be a whole party on the venue's Wi-Fi, so these two are generous.
    address: new RateLimit(6000, 60_000),
    newcomer: new RateLimit(1500, 10 * 60_000),
  };
  const sweeper = setInterval(() => Object.values(limits).forEach((l) => l.sweep()), 5 * 60_000);
  sweeper.unref();

  const spend = (limit: RateLimit, key: string | number): void => {
    if (!limit.allow(String(key))) throw new Refusal('too-fast');
  };

  const isSecret = (given: unknown, wanted: string): boolean => typeof given === 'string' && sameText(given, wanted);

  /** A person chose this password, so guessing has to be slow. Only wrong tries count. */
  const checkPassword = (who: string, given: unknown): void => {
    if (!limits.login.hasRoom(who)) throw new Refusal('too-fast');
    if (isSecret(given, deps.adminPassword)) return;
    limits.login.allow(who);
    throw new Refusal('login');
  };

  // ---------------------------------------------------------------- helpers

  const address = (c: Ctx): string => {
    const direct = c.env.incoming.socket.remoteAddress ?? 'unknown';
    if (!config.trustProxy) return direct;
    // The proxy next to us adds the last entry. Everything before it could be made up.
    return c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() || direct;
  };

  const isHttps = (c: Ctx): boolean =>
    config.publicUrl.startsWith('https:') || (config.trustProxy && c.req.header('x-forwarded-proto') === 'https');

  const cookie = (c: Ctx, name: string, value: string, maxAgeMs: number): void =>
    setCookie(c, name, value, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: isHttps(c),
      path: '/',
      maxAge: Math.floor(maxAgeMs / 1000),
    });

  const party = (c: Ctx): PartyRow => parties.byCode(c.req.param('code') ?? '');

  /** Lets the app on the home screen go on as the guest who installed it. iPhones give that app an empty cookie jar. */
  const passOf = (c: Ctx, of: PartyRow): string => {
    const token = getCookie(c, GUEST_COOKIE);
    return token && GUEST_TOKEN.test(token) ? `?pass=${signer.sign('pass', `${of.id}-${token}`, 7 * DAY)}` : '';
  };

  const usePass = (c: Ctx, of: PartyRow, pass: string): void => {
    const [, partyId, token] = signer.verify('pass', pass)?.match(/^(\d+)-(.+)$/) ?? [];
    if (token && Number(partyId) === of.id) cookie(c, GUEST_COOKIE, token, 60 * DAY);
  };

  /** The guest behind this phone. The cookie is only a random token, and only its hash is stored. */
  const guest = (c: Ctx, of: PartyRow): GuestRow => {
    let token = getCookie(c, GUEST_COOKIE);
    if (!token || !GUEST_TOKEN.test(token)) {
      spend(limits.newcomer, address(c));
      token = randomKey();
      cookie(c, GUEST_COOKIE, token, 60 * DAY);
    }
    return parties.guest(of, token);
  };

  const djCookie = (of: PartyRow): string => `7atelna_dj_${of.id}`;
  const djSubject = (of: PartyRow): string => `${of.id}-${sha256(of.dj_key).slice(0, 16)}`;

  /** The party, but only for its own DJ. A new DJ link locks the old one out. */
  const djParty = (c: Ctx): PartyRow => {
    const of = party(c);
    if (signer.verify('dj', getCookie(c, djCookie(of))) !== djSubject(of)) throw new Refusal('login');
    return of;
  };

  /** Belongs to this password, so a new one signs every old browser out. */
  const adminSubject = signer.mark(deps.adminPassword);

  const requireAdmin = (c: Ctx): void => {
    if (signer.verify('admin', getCookie(c, ADMIN_COOKIE)) !== adminSubject) throw new Refusal('login');
  };

  const body = async <T extends object>(c: Ctx): Promise<Partial<T>> => {
    const value = parseJson(await readSmall(c.env.incoming));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Refusal('bad-request');
    return value as Partial<T>;
  };

  const id = (c: Ctx, name: string): number => {
    const n = Number(c.req.param(name));
    if (!Number.isSafeInteger(n) || n < 1) throw new Refusal('not-found');
    return n;
  };

  /** Opens the live line. From here on the response belongs to the hub. */
  const goLive = (c: Ctx, of: PartyRow, role: Role, who: GuestRow | null): Response => {
    const cookies = c.res.headers.getSetCookie();
    const client = hub.join(of.id, role, who?.id ?? null, c.env.outgoing, cookies.length ? { 'Set-Cookie': cookies } : {});
    c.env.outgoing.on('close', () => parties.countOnline(of.id));
    parties.greet(of, client, who);
    return RESPONSE_ALREADY_SENT;
  };

  // ------------------------------------------------------------- middleware

  app.use(async (c, next) => {
    const started = performance.now();
    await next();
    const ms = Math.round(performance.now() - started);
    if (c.req.path.startsWith('/api/') && !c.req.path.endsWith('/react')) {
      log.info('request', { method: c.req.method, route: c.req.routePath, path: c.req.path, status: c.res.status, ms });
    }
  });

  /** The names this site answers to. Some proxies put their own name in Host and pass the real one along. */
  const isOurs = (c: Ctx, origin: string): boolean => {
    const host = hostOf(origin);
    return host !== null && [c.req.header('host'), config.trustProxy && c.req.header('x-forwarded-host'), hostOf(config.publicUrl)].includes(host);
  };

  app.use('/api/*', async (c, next) => {
    // Pages and pictures are not counted, and emoji have their own limit: a whole dance floor taps at once.
    if (!c.req.path.endsWith('/react')) spend(limits.address, address(c));
    // A page on another site cannot press buttons here on someone's behalf.
    const origin = c.req.header('origin');
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && origin && !isOurs(c, origin)) throw new Refusal('forbidden');
    await next();
    if (!c.env.outgoing.headersSent && !c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store');
  });

  app.onError((error, c) => {
    if (error instanceof Refusal) return c.json({ error: error.code, retryAt: error.retryAt }, error.status);
    log.error('crash', error, { path: c.req.path });
    return c.json({ error: 'server' satisfies ErrorCode }, 500);
  });

  /** The address to put in QR codes. "localhost" means nothing to a phone, so a laptop answers with its Wi-Fi address. */
  app.get('/api/where', (c) => {
    const host = c.req.header('host') ?? '';
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host);
    return c.json({ base: config.publicUrl || (local && lanAddress(host)) || siteOf(c), local });
  });

  app.get('/healthz', (c) => (deps.healthy() ? c.text('ok') : c.text('broken', 500)));

  // ----------------------------------------------------------------- guests

  app.get('/api/p/:code', (c) => {
    const of = party(c);
    const who = guest(c, of);
    return c.json({ party: parties.view(of), me: parties.me(of, who) });
  });

  /** For the big screen, which is not a guest and should not be counted as one. */
  app.get('/api/p/:code/exists', (c) => (party(c), c.json({ ok: true })));

  app.get('/api/p/:code/live', (c) => {
    const of = party(c);
    return goLive(c, of, 'guest', guest(c, of));
  });

  app.get('/api/p/:code/screen', (c) => goLive(c, party(c), 'screen', null));

  app.get('/api/p/:code/search', async (c) => {
    const of = party(c);
    spend(limits.search, guest(c, of).id);
    const query = cleanText(c.req.query('q'), LIMITS.text);
    const tracks = await catalog.search(query).catch(() => null);
    return c.json({ tracks: tracks ?? [], down: tracks === null });
  });

  app.post('/api/p/:code/link', async (c) => {
    const of = party(c);
    spend(limits.link, guest(c, of).id);
    const url = findLink(String((await body<{ link: string }>(c)).link ?? '').slice(0, 1000));
    if (!url) throw new Refusal('bad-request');
    return c.json(await readLink(url, catalog));
  });

  app.post('/api/p/:code/songs', async (c) => {
    const of = party(c);
    const who = guest(c, of);
    parties.checkMayAsk(of, who);
    spend(limits.ask, who.id);
    const input = await body<AskBody>(c);
    const song = await whichSong(input, catalog);
    return c.json(parties.ask(of, who, { ...song, name: input.name, note: input.note, color: input.color }));
  });

  const maxBytes = config.maxUploadMb * 1_000_000;

  /** Everything there is to say about an upload before its first byte. */
  const checkUpload = (c: Ctx) => {
    const of = party(c);
    const who = guest(c, of);
    const upload = c.req.param('upload') ?? '';
    if (!/^[\w-]{16,64}$/.test(upload)) throw new Refusal('bad-request');
    const fileId = sha256(`${who.id}.${upload}`).slice(0, 32);
    const known = parties.hasFile(of, fileId);
    if (known) return { of, who, fileId, wanted: null, arrived: parties.songResult(of, who, known.song_id) };

    parties.checkWelcome(of, who);
    const song = c.req.query('song');
    const wanted = song ? parties.wantsFileFrom(of, who, Number(song)) : null;
    if (wanted && !wanted.needs_file) throw new Refusal('not-found');
    if (!wanted) {
      parties.checkMayAsk(of, who);
      parties.checkCooldown(of, who);
    }
    if (Number(c.req.query('size')) > maxBytes) throw new Refusal('too-big');
    if (parties.spaceLeft(of) < maxBytes) throw new Refusal('storage-full');
    if (!limits.upload.hasRoom(String(who.id))) throw new Refusal('too-fast');
    return { of, who, fileId, wanted, arrived: null };
  };

  // A phone asks this before it sends a file. Turned away in the middle of one, its browser would only say that the
  // connection broke, and the guest would look for the fault in the internet.
  app.get('/api/p/:code/files/:upload', (c) => c.json({ arrived: checkUpload(c).arrived }));

  app.put('/api/p/:code/files/:upload', async (c) => {
    const { of, who, fileId, wanted, arrived } = checkUpload(c);
    if (arrived) return c.json(arrived);
    spend(limits.upload, who.id);

    const got = await receiveSong(c.env.incoming, {
      dir: config.uploadDir,
      id: fileId,
      fileName: c.req.query('file') ?? '',
      maxBytes,
    });
    const place = (): AskResult => {
      // A phone on bad internet may have sent the same file twice at once.
      const twin = parties.hasFile(of, fileId);
      if (twin) return parties.songResult(of, who, twin.song_id);
      if (wanted) {
        const now = parties.fresh(of, who);
        parties.checkWelcome(now.party, now.guest);
        parties.wantsFileFrom(now.party, now.guest, wanted.id);
        parties.addFile(of, who, wanted.id, fileId, got);
        return parties.songResult(of, who, wanted.id);
      }
      const typed = cleanText(c.req.query('title'), LIMITS.text);
      const words = typed ? splitTitle(typed) : { title: got.title, artist: got.artist };
      const track: Track = {
        source: 'link',
        id: fileId,
        title: words.title || 'Song',
        artist: words.artist,
        cover: null,
        seconds: got.seconds,
        link: null,
        host: null,
      };
      const color = Number.parseInt(c.req.query('color') ?? '', 10);
      const result = parties.ask(of, who, { track, kind: 'file', typed: true, name: c.req.query('name'), note: c.req.query('note'), color });
      parties.addFile(of, who, result.song.id, fileId, got);
      return result;
    };
    try {
      return c.json(place());
    } catch (error) {
      // The party ended or closed while the song was on its way.
      await parties.dropStray(got.stored);
      throw error;
    }
  });

  app.post('/api/p/:code/songs/:song/vote', async (c) => {
    const of = party(c);
    const who = guest(c, of);
    spend(limits.vote, who.id);
    parties.vote(of, who, id(c, 'song'), (await body<{ on: boolean }>(c)).on !== false);
    return c.json({ ok: true });
  });

  app.delete('/api/p/:code/songs/:song', async (c) => {
    const of = party(c);
    return c.json({ nextAskAt: await parties.cancel(of, guest(c, of), id(c, 'song')) });
  });

  app.post('/api/p/:code/cards', async (c) => {
    const of = party(c);
    const who = guest(c, of);
    parties.checkMayAsk(of, who);
    const input = await body<CardWords>(c);
    spend(limits.card, who.id);
    return c.json({ card: parties.sendCard(of, who, input) });
  });

  app.delete('/api/p/:code/cards/:card', (c) => {
    const of = party(c);
    parties.cancelCard(of, guest(c, of), id(c, 'card'));
    return c.json({ ok: true });
  });

  app.post('/api/p/:code/battle/:battle', async (c) => {
    const of = party(c);
    const who = guest(c, of);
    spend(limits.battle, who.id);
    parties.checkWelcome(of, who);
    parties.battles.vote(of.id, id(c, 'battle'), who.id, (await body<{ side: number }>(c)).side);
    return c.json({ ok: true });
  });

  /** What a phone needs to know to put the party on its home screen. */
  app.get('/api/p/:code/app.webmanifest', (c) => {
    const of = party(c);
    c.header('Content-Type', 'application/manifest+json');
    return c.body(
      JSON.stringify({
        id: '/',
        name: 'حطلنا',
        short_name: 'حطلنا',
        lang: 'ar',
        dir: 'rtl',
        start_url: `/${of.code}${passOf(c, of)}`,
        scope: '/',
        display: 'standalone',
        background_color: '#400a20',
        theme_color: '#400a20',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-mask-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      }),
    );
  });

  app.get('/api/push-key', (c) => c.json({ key: phones.publicKey }));

  app.post('/api/p/:code/phone', async (c) => {
    const of = party(c);
    const who = guest(c, of);
    spend(limits.phone, who.id);
    parties.checkWelcome(of, who);
    phones.remember(who.id, await body(c));
    return c.json({ ok: true });
  });

  app.delete('/api/p/:code/phone', (c) => {
    const of = party(c);
    phones.drop(guest(c, of).id);
    return c.json({ ok: true });
  });

  /** After the party, for whoever opens the link again. */
  app.get('/api/p/:code/recap', (c) => c.json(parties.recap(party(c))));

  app.post('/api/p/:code/react', async (c) => {
    const of = party(c);
    const who = guest(c, of);
    const { counts } = await body<{ counts: number[] }>(c);
    const taps = REACTIONS.map((_, i) => Math.min(12, Math.max(0, Math.floor(Number(counts?.[i]) || 0))));
    const total = taps.reduce((a, b) => a + b, 0);
    if (total === 0 || who.muted || of.ends_at <= Date.now()) return c.json({ ok: true });
    if (!limits.react.allow(String(who.id), total)) throw new Refusal('too-fast');
    parties.react(of, taps);
    return c.json({ ok: true });
  });

  // --------------------------------------------------------------------- DJ

  app.post('/api/dj/:code/login', async (c) => {
    const of = party(c);
    // Nobody can guess a key this long, so wrong ones are not counted. The whole venue can share one address,
    // and a limit would let any guest keep the DJ out.
    if (!isSecret((await body<{ key: string }>(c)).key, of.dj_key)) throw new Refusal('login');
    cookie(c, djCookie(of), signer.sign('dj', djSubject(of), 30 * DAY), 30 * DAY);
    return c.json({ party: parties.view(of) });
  });

  app.get('/api/dj/:code', (c) => c.json({ party: parties.view(djParty(c)) }));
  app.get('/api/dj/:code/live', (c) => goLive(c, djParty(c), 'dj', null));

  app.post('/api/dj/:code/songs/:song', async (c) => {
    const of = djParty(c);
    const { action } = await body<{ action: DjAction }>(c);
    if (!action || !DJ_ACTIONS.has(action)) throw new Refusal('bad-request');
    parties.act(of, id(c, 'song'), action);
    return c.json({ ok: true });
  });

  app.post('/api/dj/:code/cards/clear', (c) => {
    parties.clearScreen(djParty(c));
    return c.json({ ok: true });
  });

  app.post('/api/dj/:code/cards/:card', async (c) => {
    const of = djParty(c);
    const { action } = await body<{ action: CardAction }>(c);
    if (action !== 'show' && action !== 'skip') throw new Refusal('bad-request');
    return c.json({ screens: parties.actCard(of, id(c, 'card'), action) });
  });

  app.post('/api/dj/:code/say', async (c) => {
    const of = djParty(c);
    return c.json({ screens: parties.say(of, await body(c)) });
  });

  app.post('/api/dj/:code/break', async (c) => {
    parties.takeBreak(djParty(c), (await body<{ minutes: number }>(c)).minutes);
    return c.json({ ok: true });
  });

  app.post('/api/dj/:code/countdown', async (c) => {
    parties.setCountdown(djParty(c), await body(c));
    return c.json({ ok: true });
  });

  app.post('/api/dj/:code/battle', async (c) => {
    const of = djParty(c);
    parties.startBattle(of, (await body<{ songs: number[] }>(c)).songs);
    return c.json({ ok: true });
  });

  app.delete('/api/dj/:code/battle', (c) => {
    parties.battles.stop(djParty(c).id);
    return c.json({ ok: true });
  });

  app.post('/api/dj/:code/undo', async (c) => {
    const of = djParty(c);
    parties.undo(of, (await body<{ song: number }>(c)).song);
    return c.json({ ok: true });
  });

  app.post('/api/dj/:code/settings', async (c) => {
    parties.djSettings(djParty(c), await body(c));
    return c.json({ ok: true });
  });

  app.post('/api/dj/:code/guests/:guest/mute', async (c) => {
    parties.mute(djParty(c), id(c, 'guest'), (await body<{ on: boolean }>(c)).on !== false);
    return c.json({ ok: true });
  });

  app.get('/api/dj/:code/songs/:song/preview', async (c) => {
    const { source, sourceId, link, file } = parties.previewSource(djParty(c), id(c, 'song'));
    const code = c.req.param('code');
    const answer = async (): Promise<Preview> => {
      if (file) return { kind: 'audio', url: `/api/dj/${encodeURIComponent(code)}/files/${file.id}` };
      const video = youtubeIdOf(link);
      if (video) return { kind: 'youtube', id: video };
      const sample = source && sourceId ? await catalog.sample(source, sourceId).catch(() => null) : null;
      if (sample) return { kind: 'audio', url: sample };
      if (link) return { kind: 'link', url: link };
      throw new Refusal('not-found');
    };
    return c.json(await answer());
  });

  app.get('/api/dj/:code/files/:file', async (c) => {
    const of = djParty(c);
    const file = parties.hasFile(of, c.req.param('file'));
    if (!file) throw new Refusal('not-found');
    return sendFile(c, file, parties.downloadName(file), config.uploadDir);
  });

  app.post('/api/dj/:code/files/:file/saved', (c) => {
    parties.fileSaved(djParty(c), c.req.param('file'));
    return c.json({ ok: true });
  });

  // ------------------------------------------------------------------ admin

  app.post('/api/admin/login', async (c) => {
    // On the venue's Wi-Fi everyone can share one address. A guest who plays with the password must not lock the owner
    // out, so a browser that signed in before has tries of its own.
    const known = signer.verify('known', getCookie(c, KNOWN_COOKIE));
    checkPassword(known ? `known ${known}` : address(c), (await body<{ password: string }>(c)).password);
    cookie(c, ADMIN_COOKIE, signer.sign('admin', adminSubject, 14 * DAY), 14 * DAY);
    cookie(c, KNOWN_COOKIE, signer.sign('known', known ?? randomKey(), 365 * DAY), 365 * DAY);
    return c.json({ ok: true });
  });

  app.post('/api/admin/logout', (c) => {
    cookie(c, ADMIN_COOKIE, '', 0);
    return c.json({ ok: true });
  });

  app.use('/api/admin/parties/*', async (c, next) => {
    requireAdmin(c);
    await next();
  });

  app.get('/api/admin/parties', (c) => {
    requireAdmin(c);
    return c.json({ parties: parties.adminList() } satisfies AdminInfo);
  });

  app.post('/api/admin/parties', async (c) => {
    requireAdmin(c);
    return c.json({ id: parties.create(await body(c)).id });
  });

  app.post('/api/admin/logos', async (c) => {
    requireAdmin(c);
    return c.json({ logo: parties.addLogo(await readUpTo(c.env.incoming, LIMITS.logoBytes)) });
  });

  app.patch('/api/admin/parties/:id', async (c) => {
    parties.update(id(c, 'id'), await body(c));
    return c.json({ ok: true });
  });

  app.post('/api/admin/parties/:id/dj-key', (c) => {
    parties.newDjKey(id(c, 'id'));
    return c.json({ ok: true });
  });

  app.post('/api/admin/parties/:id/end', async (c) => {
    await parties.end(id(c, 'id'));
    return c.json({ ok: true });
  });

  app.delete('/api/admin/parties/:id', async (c) => {
    await parties.remove(id(c, 'id'));
    return c.json({ ok: true });
  });

  app.all('/api/*', () => {
    throw new Refusal('not-found');
  });

  // ------------------------------------------------------------------ pages

  const siteOf = (c: Ctx): string => config.publicUrl || `${isHttps(c) ? 'https' : 'http'}://${c.req.header('host') ?? ''}`;

  const page = (c: Ctx, name: 'guest' | 'dj' | 'screen' | 'admin', title?: string): Response => {
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) c.header(key, value);
    c.header('Cache-Control', 'no-cache');
    return c.html(pages.html(name, { title, url: siteOf(c) }));
  };

  // Not under /api, where every request of a venue's one address is counted. A name never gets another picture.
  app.get('/logos/:id', (c) => {
    const { mime, bytes } = parties.logo(c.req.param('id'));
    c.header('Content-Type', mime);
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Cache-Control', 'public, max-age=31536000, immutable');
    return c.body(new Uint8Array(bytes));
  });

  app.get('/admin', (c) => page(c, 'admin'));
  app.get('/dj/:code', (c) => page(c, 'dj'));
  app.get('/screen/:code', (c) => page(c, 'screen'));
  app.get('/', (c) => {
    const only = parties.onlyLive();
    return only ? c.redirect(`/${only.code}`, 302) : page(c, 'guest');
  });
  app.get('*', (c) => {
    const file = pages.asset(c.req.path, c.req.header('accept-encoding') ?? '');
    if (file) {
      c.header('X-Content-Type-Options', 'nosniff');
      for (const [key, value] of Object.entries(file.headers)) c.header(key, value);
      return c.body(file.body);
    }
    const code = c.req.path.match(/^\/([\w-]{3,24})\/?$/)?.[1];
    const known = code ? find(parties, code) : undefined;
    const pass = c.req.query('pass');
    if (known && pass) {
      usePass(c, known, pass);
      return c.redirect(`/${known.code}`, 302);
    }
    return page(c, 'guest', known?.name);
  });

  return app;
};

type Chosen = { track: Track; kind: 'catalog' | 'link' | 'text'; typed: boolean };

/** Anyone can put any title and picture on these sites, so only a song that the catalog knows too is safe to show unseen. */
const isAnyones = (track: Track): boolean => track.source === 'link' && (track.host === 'YouTube' || track.host === 'SoundCloud');

/** The words and the cover come from the catalog or the site. Anything the guest typed is marked, so it stays private. */
const whichSong = async (input: Partial<AskBody>, catalog: Catalog): Promise<Chosen> => {
  const typedTitle = cleanText(input.text, LIMITS.text);
  if (input.pick) {
    const { source, id } = input.pick;
    if ((source !== 'deezer' && source !== 'itunes') || typeof id !== 'string') throw new Refusal('bad-request');
    const track = await catalog.byId(source, id).catch(() => null);
    if (!track) throw new Refusal('not-found');
    return { track, kind: 'catalog', typed: false };
  }
  if (input.link) {
    const url = findLink(String(input.link).slice(0, 1000));
    if (!url) throw new Refusal('bad-request');
    const { track, recognised } = await readLink(url, catalog);
    if (recognised || !typedTitle) return { track, kind: 'link', typed: !recognised || isAnyones(track) };
    return { track: { ...track, title: typedTitle }, kind: 'link', typed: true };
  }
  if (!typedTitle) throw new Refusal('bad-request');
  return {
    track: { source: 'link', id: '', title: typedTitle, artist: '', cover: null, seconds: null, link: null, host: null },
    kind: 'text',
    typed: true,
  };
};

const sendFile = async (c: Ctx, file: FileRow, name: string, dir: string): Promise<Response> => {
  const path = join(dir, file.stored);
  const size = (await stat(path).catch(() => null))?.size;
  if (!size) throw new Refusal('not-found');
  c.header('Content-Type', file.mime);
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Content-Security-Policy', "default-src 'none'; sandbox");
  c.header('Content-Disposition', `attachment; filename="song.${file.ext}"; filename*=UTF-8''${encodeURIComponent(name)}`);
  c.header('Accept-Ranges', 'bytes');
  c.header('Cache-Control', 'private, max-age=3600');
  // Safari plays audio only from servers that answer ranges.
  const range = c.req.header('range')?.match(/^bytes=(\d*)-(\d*)$/);
  const [from, to] = range ? rangeOf(range[1] ?? '', range[2] ?? '', size) : [0, size - 1];
  if (from > to || from >= size) {
    c.header('Content-Range', `bytes */${size}`);
    return c.body(null, 416);
  }
  if (range) c.header('Content-Range', `bytes ${from}-${to}/${size}`);
  c.header('Content-Length', String(to - from + 1));
  const stream = Readable.toWeb(createReadStream(path, { start: from, end: to })) as ReadableStream;
  return c.body(stream, range ? 206 : 200);
};

const rangeOf = (from: string, to: string, size: number): [number, number] =>
  from === '' ? [Math.max(0, size - Number(to)), size - 1] : [Number(from), to === '' ? size - 1 : Math.min(Number(to), size - 1)];

const MAX_JSON_BYTES = 16 * 1024;

const readSmall = async (incoming: IncomingMessage): Promise<string> => (await readUpTo(incoming, MAX_JSON_BYTES)).toString('utf8');

const readUpTo = async (incoming: IncomingMessage, most: number): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of incoming as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > most) throw new Refusal('too-big');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
};

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const hostOf = (origin: string): string | null => {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
};

const find = (parties: Parties, code: string): PartyRow | undefined => {
  try {
    return parties.byCode(code);
  } catch {
    return undefined;
  }
};

/** Network cards made up by Docker, WSL, VPNs and virtual machines. Phones cannot reach those. */
const VIRTUAL_CARD = /docker|veth|vethernet|wsl|hyper-v|virtualbox|vbox|vmware|vmnet|vpn|wintun|utun|\btun|\btap|tailscale|zerotier|^zt|wireguard|^wg|^br-|bridge|loopback/i;
/** A real card has a hardware address. A VPN's tunnel has none, whatever it calls itself. */
const NO_HARDWARE = '00:00:00:00:00:00';

/** This computer's address on the Wi-Fi, out of everything it is connected to. */
export const wifiAddress = (connected: ReturnType<typeof networkInterfaces>): string | null => {
  const cards = Object.entries(connected).flatMap(([name, nets]) =>
    (nets ?? [])
      .filter((net) => net.family === 'IPv4' && !net.internal)
      .map(({ address, mac }) => ({ address, virtual: mac === NO_HARDWARE || VIRTUAL_CARD.test(name) })),
  );
  // Home and venue Wi-Fi nearly always hands out 192.168 or 10 addresses.
  const rank = ({ address, virtual }: { address: string; virtual: boolean }): number =>
    (virtual ? 10 : 0) + (address.startsWith('192.168.') ? 0 : address.startsWith('10.') ? 1 : 2);
  return cards.sort((a, b) => rank(a) - rank(b))[0]?.address ?? null;
};

const lanAddress = (host: string): string | null => {
  const address = wifiAddress(networkInterfaces());
  const port = host.match(/:(\d+)$/)?.[1];
  return address ? `http://${address}${port ? `:${port}` : ''}` : null;
};
