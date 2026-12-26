import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

try {
  process.loadEnvFile();
} catch {
  // No .env file here. Everything below has a default.
}

const int = (value: string | undefined, fallback: number): number => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

const isOn = (value: string | undefined): boolean => /^(1|true|yes|on)$/i.test(value ?? '');

/** "dj.example.com/" → "https://dj.example.com" */
const address = (value: string | undefined): string => {
  const text = (value ?? '').trim().replace(/\/+$/, '');
  return !text || /^https?:\/\//i.test(text) ? text : `https://${text}`;
};

const dataDir = resolve(process.env.DATA_DIR ?? './data');

export const config = {
  port: int(process.env.PORT, 3000),
  dataDir,
  uploadDir: join(dataDir, 'uploads'),
  /** Empty means "make one up at start and print it". */
  adminPassword: process.env.ADMIN_PASSWORD ?? '',
  /** The address guests open, e.g. https://hattelna.example.com. Empty means "whatever the browser shows". */
  publicUrl: address(process.env.PUBLIC_URL),
  /** Behind Coolify/Traefik/nginx the visitor's address arrives in X-Forwarded-For. */
  trustProxy: isOn(process.env.TRUST_PROXY),
  maxUploadMb: int(process.env.MAX_UPLOAD_MB, 20),
  maxPartyMb: int(process.env.MAX_PARTY_MB, 2048),
  /** Store country for the backup song search. */
  musicCountry: process.env.MUSIC_COUNTRY ?? 'AE',
  deezerUrl: process.env.DEEZER_URL ?? 'https://api.deezer.com',
  /** Only the tests fill this in: one address that may be sent notifications besides the real push services. */
  pushUrl: '',
  /** Long enough for a DJ who pressed the wrong row to take it back before a phone buzzes. */
  pushDelayMs: 4000,
  itunesUrl: process.env.ITUNES_URL ?? 'https://itunes.apple.com',
};

export type Config = typeof config;

export const prepareDirs = (c: Config): void => {
  mkdirSync(c.uploadDir, { recursive: true });
};
