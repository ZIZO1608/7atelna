import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';

type Asset = { headers: Record<string, string>; body: Uint8Array<ArrayBuffer> };
type Stored = { type: string; long: boolean; plain: Uint8Array<ArrayBuffer>; br?: Uint8Array<ArrayBuffer>; gzip?: Uint8Array<ArrayBuffer> };

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

const FILES = { guest: 'index.html', dj: 'dj.html', screen: 'screen.html', admin: 'admin.html' } as const;

/** Reads the built site into memory once. Only files found then can be served, so no request can reach anything else on disk. */
export class Pages {
  readonly #files = new Map<string, Stored>();

  constructor(dir: string) {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || /\.(br|gz)$/.test(entry.name)) continue;
      const path = join(entry.parentPath, entry.name);
      const read = (suffix: string) => (existsSync(path + suffix) ? new Uint8Array(readFileSync(path + suffix)) : undefined);
      const url = `/${relative(dir, path).split(sep).join('/')}`;
      this.#files.set(url, {
        type: TYPES[extname(entry.name)] ?? 'application/octet-stream',
        long: url.startsWith('/assets/'),
        plain: new Uint8Array(readFileSync(path)),
        br: read('.br'),
        gzip: read('.gz'),
      });
    }
  }

  asset(url: string, accepts: string): Asset | null {
    const file = this.#files.get(url);
    if (!file || url.endsWith('.html')) return null;
    const headers: Record<string, string> = {
      'Content-Type': file.type,
      'Cache-Control': file.long ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
      Vary: 'Accept-Encoding',
    };
    if (file.br && /\bbr\b/.test(accepts)) return { headers: { ...headers, 'Content-Encoding': 'br' }, body: file.br };
    if (file.gzip && /\bgzip\b/.test(accepts)) return { headers: { ...headers, 'Content-Encoding': 'gzip' }, body: file.gzip };
    return { headers, body: file.plain };
  }

  /** The page, with the party's name in the tags WhatsApp and Instagram read when someone shares the link. */
  html(name: keyof typeof FILES, about: { title?: string | undefined; url: string }): string {
    const file = this.#files.get(`/${FILES[name]}`);
    if (!file) return '<!doctype html><meta charset="utf-8"><title>Hattelna</title><p>The site is not built yet. Run: npm run build';
    const title = about.title ? `حطلنا | ${about.title}` : 'حطلنا | Hattelna';
    return new TextDecoder()
      .decode(file.plain)
      .replaceAll('__TITLE__', escapeHtml(title))
      .replaceAll('__SITE__', escapeHtml(about.url));
  }
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);
