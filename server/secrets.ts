import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** No vowels and no look-alikes, so a code can be read out loud and never spells a word. */
const CODE_ALPHABET = 'BCDFGHJKMNPQRSTVWXZ23456789';

export const randomCode = (length = 5): string =>
  Array.from({ length }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

export const randomKey = (bytes = 18): string => randomBytes(bytes).toString('base64url');

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('base64url');

export const sameText = (a: string, b: string): boolean =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

/** Signs cookies. The secret lives in the data folder so logins survive a restart. */
export class Signer {
  readonly #secret: Buffer;

  constructor(dataDir: string) {
    const path = join(dataDir, 'secret.key');
    if (!existsSync(path)) writeFileSync(path, randomBytes(32), { mode: 0o600 });
    this.#secret = readFileSync(path);
  }

  #mac(body: string): string {
    return createHmac('sha256', this.#secret).update(body).digest('base64url');
  }

  /** Changes whenever the text does, and gives nothing away about it. */
  mark(text: string): string {
    return this.#mac(`mark.${text}`).slice(0, 22);
  }

  sign(purpose: string, subject: string, ttlMs: number): string {
    const body = `${purpose}.${subject}.${Date.now() + ttlMs}`;
    return `${body}.${this.#mac(body)}`;
  }

  /** Gives back the subject, or null if the token is forged, expired or meant for something else. */
  verify(purpose: string, token: string | undefined): string | null {
    const parts = token?.split('.') ?? [];
    if (parts.length !== 4) return null;
    const [gotPurpose, subject, expires, mac] = parts as [string, string, string, string];
    if (!sameText(mac, this.#mac(`${gotPurpose}.${subject}.${expires}`))) return null;
    if (gotPurpose !== purpose || Number(expires) < Date.now()) return null;
    return subject;
  }
}
