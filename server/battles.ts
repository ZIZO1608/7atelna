import { BATTLE_SECONDS, TAPE_COLORS, type Battle, type BattleSide, type LiveMessage, type Song } from '../shared/types.ts';
import type { Db } from './db.ts';
import { Refusal } from './errors.ts';
import { frame, type Hub } from './hub.ts';

type BattleRow = { id: number; party_id: number; song_a: number; song_b: number; ends_at: number };

/** Votes that arrive together travel together. Pages wait longer than this before they name the winner. */
const TELL_MS = 300;
/** The DJ can still line up the winner for a while. */
const KEPT_MS = 10 * 60_000;

/**
 * Two songs against each other. Nothing has to happen when the minute is over: every page knows when that is and
 * already has the last numbers, so a server that restarts in the middle changes nothing.
 */
export class Battles {
  readonly #db: Db;
  readonly #hub: Hub;
  readonly #telling = new Map<number, NodeJS.Timeout>();

  constructor(db: Db, hub: Hub) {
    this.#db = db;
    this.#hub = hub;
  }

  start(partyId: number, songA: number, songB: number): void {
    const last = this.#latest(partyId);
    if (last && last.ends_at > Date.now()) throw new Refusal('bad-request');
    this.#db.prepare('INSERT INTO battles (party_id, song_a, song_b, ends_at) VALUES (?, ?, ?, ?)').run(partyId, songA, songB, Date.now() + BATTLE_SECONDS * 1000);
    this.#tell(partyId);
  }

  /** Everyone has one vote, and may change sides until the time is up. */
  vote(partyId: number, battleId: number, guestId: number, side: unknown): void {
    if (side !== 0 && side !== 1) throw new Refusal('bad-request');
    const battle = this.#latest(partyId);
    if (battle?.id !== battleId || battle.ends_at <= Date.now()) throw new Refusal('battle-over');
    this.#db
      .prepare('INSERT INTO battle_votes (battle_id, guest_id, side) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET side = excluded.side')
      .run(battleId, guestId, side);
    if (!this.#telling.has(partyId)) this.#telling.set(partyId, setTimeout(() => this.#tell(partyId), TELL_MS));
  }

  /** Takes the battle off every screen, in the middle of it or after. */
  stop(partyId: number): void {
    const battle = this.#latest(partyId);
    if (battle) this.#db.prepare('DELETE FROM battles WHERE id = ?').run(battle.id);
    this.#tell(partyId);
  }

  /** The battle a page should know about, with the side its guest is on. */
  current(partyId: number, guestId: number | null = null): Battle | null {
    const battle = this.#latest(partyId);
    if (!battle || battle.ends_at + KEPT_MS < Date.now()) return null;
    const [a, b] = [this.#side(battle, battle.song_a, 0), this.#side(battle, battle.song_b, 1)];
    // Two tapes of one colour could not be told apart from across the room.
    if (a.color === b.color) b.color = (b.color + 3) % TAPE_COLORS;
    const mine = this.#db.prepare('SELECT side FROM battle_votes WHERE battle_id = ? AND guest_id = ?').get(battle.id, guestId) as { side: 0 | 1 } | undefined;
    return { id: battle.id, sides: [a, b], endsAt: battle.ends_at, mine: mine?.side ?? null };
  }

  /** True for a song in the battle that pages still know about. Without it there would be no battle left. */
  holds(partyId: number, songId: number): boolean {
    return this.current(partyId)?.sides.some((side) => side.song === songId) ?? false;
  }

  close(): void {
    for (const timer of this.#telling.values()) clearTimeout(timer);
  }

  #latest(partyId: number): BattleRow | undefined {
    return this.#db.prepare('SELECT * FROM battles WHERE party_id = ? ORDER BY id DESC LIMIT 1').get(partyId) as BattleRow | undefined;
  }

  #side(battle: BattleRow, songId: number, side: 0 | 1): BattleSide {
    return {
      ...(this.#db
        .prepare(
          `SELECT id AS song, title, artist, cover, color,
             (SELECT count(*) FROM battle_votes v JOIN guests g ON g.id = v.guest_id WHERE v.battle_id = ? AND v.side = ? AND g.muted = 0) AS votes
           FROM songs WHERE id = ?`,
        )
        .get(battle.id, side, songId) as BattleSide),
    };
  }

  #tell(partyId: number): void {
    clearTimeout(this.#telling.get(partyId));
    this.#telling.delete(partyId);
    const battle = this.current(partyId);
    // Everyone gets the same words, so whose side a phone is on stays with that phone.
    if (battle) delete battle.mine;
    const message = frame({ type: 'battle', battle } satisfies LiveMessage<Song>);
    for (const client of this.#hub.room(partyId)) client.send(message);
  }
}
