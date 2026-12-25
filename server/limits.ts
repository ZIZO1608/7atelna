/** Token buckets kept in memory: `max` at once, refilled evenly over `perMs`. */
type Bucket = { tokens: number; at: number };

export class RateLimit {
  readonly #buckets = new Map<string, Bucket>();
  readonly #max: number;
  readonly #perMs: number;

  constructor(max: number, perMs: number) {
    this.#max = max;
    this.#perMs = perMs;
  }

  allow(key: string, cost = 1): boolean {
    const now = Date.now();
    const bucket = this.#buckets.get(key) ?? { tokens: this.#max, at: now };
    // A laptop may set its clock back when it finds the internet. That must not empty everyone's bucket.
    const passed = Math.max(0, now - bucket.at);
    bucket.tokens = Math.min(this.#max, bucket.tokens + (passed / this.#perMs) * this.#max);
    bucket.at = now;
    this.#buckets.set(key, bucket);
    if (bucket.tokens < cost) return false;
    bucket.tokens -= cost;
    return true;
  }

  /** True while at least one try is left. Looking does not use one up. */
  hasRoom(key: string): boolean {
    return this.allow(key, 0) && (this.#buckets.get(key)?.tokens ?? 0) >= 1;
  }

  /** Forgets buckets that have been full for a while. */
  sweep(): void {
    const cutoff = Date.now() - this.#perMs;
    for (const [key, bucket] of this.#buckets) if (bucket.at < cutoff) this.#buckets.delete(key);
  }
}

/** Keeps our own calls under another service's limit. They wait their turn, and give up when the line is too long. */
export class Pace {
  readonly #gapMs: number;
  readonly #burst: number;
  #free = 0;

  /** `burst` calls may go at once, then one every `gapMs`. */
  constructor(burst: number, gapMs: number) {
    this.#burst = burst;
    this.#gapMs = gapMs;
  }

  async turn(patienceMs: number): Promise<void> {
    const now = Date.now();
    const slot = Math.max(this.#free, now - this.#gapMs * (this.#burst - 1));
    const wait = slot - now;
    if (wait > patienceMs) throw new Error('too many calls at once');
    this.#free = slot + this.#gapMs;
    if (wait > 0) await new Promise((done) => setTimeout(done, wait));
  }
}
