import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateRequestDetails, generateVAPIDKeys } from 'web-push';
import type { Push } from '../shared/types.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { Refusal } from './errors.ts';
import { log } from './log.ts';

type PhoneRow = { guest_id: number; endpoint: string; p256dh: string; auth: string; lang: 'ar' | 'en' };
type Keys = { publicKey: string; privateKey: string };

/** The push services of Chrome, Firefox, Safari and Edge. The address comes from the phone, and must not send this server anywhere else. */
const SERVICES = /^(fcm\.googleapis\.com|jmt17\.google\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*notify\.windows\.com)$/;
/** A phone that was off for longer has missed the song anyway. */
const KEEP_SECONDS = 30 * 60;
/** The party ends in the early morning, and the recap is for the day after. */
const KEEP_RECAP_SECONDS = 12 * 3600;
const TIMEOUT_MS = 10_000;
const AT_ONCE = 20;

/** Phones that asked to be told about their songs while the page is closed. */
export class Phones {
  readonly #db: Db;
  readonly #keys: Keys;
  readonly #subject: string;
  readonly #alsoAllowed: string;

  constructor(db: Db, config: Config) {
    this.#db = db;
    // Push services want to know which site is talking to them.
    this.#subject = config.publicUrl.startsWith('https:') ? config.publicUrl : 'https://example.com';
    this.#alsoAllowed = config.pushUrl;
    this.#keys = keysIn(config.dataDir);
  }

  get publicKey(): string {
    return this.#keys.publicKey;
  }

  remember(guestId: number, input: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown }; lang?: unknown }): void {
    const { endpoint, keys, lang } = input;
    if (!this.#isService(endpoint) || !isKey(keys?.p256dh, 65) || !isKey(keys?.auth, 16)) throw new Refusal('bad-request');
    this.#db
      .prepare('INSERT OR REPLACE INTO phones (guest_id, endpoint, p256dh, auth, lang) VALUES (?, ?, ?, ?, ?)')
      .run(guestId, endpoint, keys.p256dh, keys.auth, lang === 'en' ? 'en' : 'ar');
  }

  drop(guestId: number): void {
    this.#db.prepare('DELETE FROM phones WHERE guest_id = ?').run(guestId);
  }

  ofParty(partyId: number): number[] {
    const rows = this.#db.prepare('SELECT guest_id AS id FROM phones WHERE guest_id IN (SELECT id FROM guests WHERE party_id = ?)').all(partyId) as { id: number }[];
    return rows.map(({ id }) => id);
  }

  forget(partyId: number): void {
    this.#db.prepare('DELETE FROM phones WHERE guest_id IN (SELECT id FROM guests WHERE party_id = ?)').run(partyId);
  }

  /** Nobody waits for this, and a push service that is down must not hold up the DJ. */
  tell(guestIds: number[], push: Omit<Push, 'lang'>): void {
    const find = this.#db.prepare('SELECT * FROM phones WHERE guest_id = ?');
    const phones = guestIds.flatMap((id) => (find.get(id) as PhoneRow | undefined) ?? []);
    void this.#sendAll(phones, push);
  }

  async #sendAll(phones: PhoneRow[], push: Omit<Push, 'lang'>): Promise<void> {
    const left = [...phones];
    const worker = async () => {
      for (let phone = left.shift(); phone; phone = left.shift()) await this.#send(phone, push).catch((error) => log.warn('push-failed', { message: String(error) }));
    };
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, left.length) }, worker));
  }

  async #send(phone: PhoneRow, push: Omit<Push, 'lang'>): Promise<void> {
    const { endpoint, p256dh, auth, lang } = phone;
    const words: Push = { ...push, lang };
    const { headers, body } = generateRequestDetails({ endpoint, keys: { p256dh, auth } }, JSON.stringify(words), {
      TTL: push.kind === 'recap' ? KEEP_RECAP_SECONDS : KEEP_SECONDS,
      urgency: 'high',
      vapidDetails: { subject: this.#subject, ...this.#keys },
    });
    const answer = await fetch(endpoint, {
      method: 'POST',
      headers: headers as Record<string, string>,
      body: new Uint8Array(body ?? []),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await answer.body?.cancel();
    // The guest took the permission back or removed the app.
    if (answer.status === 404 || answer.status === 410) this.#db.prepare('DELETE FROM phones WHERE endpoint = ?').run(endpoint);
    else if (!answer.ok) log.warn('push-refused', { status: answer.status, host: new URL(endpoint).hostname });
  }

  #isService(endpoint: unknown): endpoint is string {
    if (typeof endpoint !== 'string' || endpoint.length > 1000) return false;
    if (this.#alsoAllowed && endpoint.startsWith(this.#alsoAllowed)) return true;
    try {
      const { protocol, hostname, port, username } = new URL(endpoint);
      return protocol === 'https:' && port === '' && username === '' && SERVICES.test(hostname);
    } catch {
      return false;
    }
  }
}

const isKey = (value: unknown, bytes: number): value is string =>
  typeof value === 'string' && /^[\w-]+=*$/.test(value) && Buffer.from(value, 'base64url').length === bytes;

/** Phones trust only the keys they signed up with, so these stay the same for as long as the data folder does. */
const keysIn = (dataDir: string): Keys => {
  const path = join(dataDir, 'push.json');
  if (!existsSync(path)) writeFileSync(path, JSON.stringify(generateVAPIDKeys()), { mode: 0o600 });
  return JSON.parse(readFileSync(path, 'utf8')) as Keys;
};
