import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LiveMessage, Song } from '../shared/types.ts';
import { config as base, type Config } from '../server/config.ts';
import { start } from '../server/start.ts';
import { startMusicServer } from './fixtures/music.ts';

process.env.LOG = 'off';
export const PASSWORD = 'open sesame';

export type Answer = { status: number; body: any; headers: Headers };

/** One browser: keeps its own cookies. */
export class Browser {
  readonly #base: string;
  readonly #cookies = new Map<string, string>();
  constructor(baseUrl: string) {
    this.#base = baseUrl;
  }
  async #send(path: string, init: RequestInit & { duplex?: 'half' } = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.#cookies.size) headers.set('cookie', [...this.#cookies].map(([k, v]) => `${k}=${v}`).join('; '));
    const response = await fetch(this.#base + path, { ...init, headers, redirect: 'manual' });
    for (const line of response.headers.getSetCookie()) {
      const [pair = ''] = line.split(';');
      this.#cookies.set(pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1));
    }
    return response;
  }
  async raw(method: string, path: string, body?: Uint8Array | string, headers: Record<string, string> = {}): Promise<Answer> {
    const response = await this.#send(path, { method, body: body as BodyInit, headers });
    const type = response.headers.get('content-type') ?? '';
    const value = type.includes('json') ? await response.json() : new Uint8Array(await response.arrayBuffer());
    return { status: response.status, body: value, headers: response.headers };
  }
  get = (path: string, headers?: Record<string, string>) => this.raw('GET', path, undefined, headers);
  post = (path: string, body: unknown = {}, headers: Record<string, string> = {}) =>
    this.raw('POST', path, JSON.stringify(body), { 'content-type': 'application/json', ...headers });
  patch = (path: string, body: unknown) => this.raw('PATCH', path, JSON.stringify(body), { 'content-type': 'application/json' });
  del = (path: string) => this.raw('DELETE', path);
  put = (path: string, body: Uint8Array) => this.raw('PUT', path, body);

  /** Opens the live line and collects what arrives. */
  async live<S extends Song = Song>(path: string) {
    const abort = new AbortController();
    const response = await this.#send(path, { signal: abort.signal });
    const messages: LiveMessage<S>[] = [];
    let wake = () => {};
    const reading = (async () => {
      let text = '';
      const decoder = new TextDecoder();
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        text += decoder.decode(chunk, { stream: true });
        for (let end = text.indexOf('\n\n'); end >= 0; end = text.indexOf('\n\n')) {
          const block = text.slice(0, end);
          text = text.slice(end + 2);
          if (block.startsWith('data: ')) messages.push(JSON.parse(block.slice(6)));
        }
        wake();
      }
    })().catch(() => {});
    const until = async <T>(find: (all: LiveMessage<S>[]) => T | undefined | false, ms = 4000): Promise<T> => {
      const deadline = Date.now() + ms;
      for (;;) {
        const got = find(messages);
        if (got) return got as T;
        if (Date.now() > deadline) throw new Error(`nothing matched in ${JSON.stringify(messages).slice(0, 900)}`);
        await new Promise<void>((done) => {
          wake = done;
          setTimeout(done, 100);
        });
      }
    };
    /** The song list as the page would show it now. */
    const songs = (): Map<number, S> => {
      const map = new Map<number, S>();
      for (const m of messages) {
        if (m.type === 'hello') {
          map.clear();
          for (const s of m.songs) map.set(s.id, s);
        }
        if (m.type === 'songs') {
          for (const s of m.up) map.set(s.id, s);
          for (const id of m.gone) map.delete(id);
        }
      }
      return map;
    };
    return { status: response.status, messages, until, songs, ended: reading, close: async () => (abort.abort(), await reading) };
  }
}

export const startApp = async (overrides: Partial<Config> = {}, password = PASSWORD) => {
  const dir = mkdtempSync(join(tmpdir(), '7atelna-test-'));
  const music = await startMusicServer();
  const config: Config = {
    ...base,
    // A .env file in this folder must not change what the tests check.
    publicUrl: '',
    trustProxy: false,
    maxPartyMb: 2048,
    dataDir: dir,
    uploadDir: join(dir, 'uploads'),
    port: 0,
    pushDelayMs: 50,
    deezerUrl: music.url,
    itunesUrl: music.url,
    maxUploadMb: 1,
    ...overrides,
  };
  const { db, parties, port, stop } = await start(config, password, '127.0.0.1');
  const url = `http://127.0.0.1:${port}`;

  const admin = new Browser(url);
  await admin.post('/api/admin/login', { password });
  /** Creates a party and gives back its code and DJ key. */
  const party = async (name = 'سهرة رأس السنة', settings: Record<string, unknown> = {}) => {
    const { body } = await admin.post('/api/admin/parties', { name });
    await admin.patch(`/api/admin/parties/${body.id}`, settings);
    const list = (await admin.get('/api/admin/parties')).body.parties;
    return list.find((p: { id: number }) => p.id === body.id) as { id: number; code: string; djKey: string };
  };
  const dj = async (p: { code: string; djKey: string }) => {
    const browser = new Browser(url);
    await browser.post(`/api/dj/${p.code}/login`, { key: p.djKey });
    return browser;
  };
  return {
    url, dir, music, db, parties, admin, party, dj, config,
    browser: () => new Browser(url),
    stop: async () => {
      await stop();
      music.server.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
};
