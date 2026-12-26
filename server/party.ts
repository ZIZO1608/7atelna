import { createHash } from 'node:crypto';
import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  CARD_DESIGNS,
  COUNTDOWN_KINDS,
  LIMITS,
  REACTIONS,
  SAYINGS,
  TAPE_COLORS,
  type AdminParty,
  type AskResult,
  type Asker,
  type Card,
  type CardAction,
  type CardDesign,
  type CardStatus,
  type Countdown,
  type DjAction,
  type DjSong,
  type LiveMessage,
  type Me,
  type Party,
  type Recap,
  type Saying,
  type ScreenSong,
  type Song,
  type SongKind,
  type SongStatus,
  type Sponsor,
  type Track,
  type Words,
} from '../shared/types.ts';
import { Battles } from './battles.ts';
import type { Config } from './config.ts';
import { transaction, type Db } from './db.ts';
import { Refusal } from './errors.ts';
import { frame, type Client, type Hub } from './hub.ts';
import { log } from './log.ts';
import type { Catalog } from './music/catalog.ts';
import { randomCode, randomKey, sha256 } from './secrets.ts';
import { cleanText, safeFileName, saysNothing, songKey } from '../shared/text.ts';
import type { Phones } from './phones.ts';
import type { Received } from './uploads.ts';

export type PartyRow = {
  id: number;
  code: string;
  name: string;
  dj_key: string;
  open: number;
  cooldown_min: number;
  created_at: number;
  ends_at: number;
  battles: number;
  recap: number;
  breaks: number;
  back_at: number | null;
  countdown_at: number | null;
  countdown_kind: Countdown['kind'];
  countdown_text: string;
};

export type GuestRow = { id: number; party_id: number; name: string; muted: number; last_ask_at: number };

type SongRow = {
  id: number;
  party_id: number;
  guest_id: number | null;
  song_key: string;
  kind: SongKind;
  title: string;
  artist: string;
  cover: string | null;
  seconds: number | null;
  bpm: number | null;
  source: string | null;
  source_id: string | null;
  link: string | null;
  host: string | null;
  color: number;
  public: number;
  status: SongStatus;
  line_order: number;
  needs_file: number;
  asked_at: number;
  changed_at: number;
  votes: number;
};

export type FileRow = {
  id: string;
  party_id: number;
  song_id: number;
  stored: string;
  ext: string;
  mime: string;
  bytes: number;
  kbps: number | null;
  lossless: number;
  saved_at: number | null;
};

type CardRow = {
  id: number;
  party_id: number;
  guest_id: number;
  design: CardDesign;
  to_name: string;
  text: string;
  from_name: string;
  status: CardStatus;
  sent_at: number;
  changed_at: number;
  muted: number;
};

type VoteRow = { guest_id: number; name: string; note: string; shown_name: string; shown_note: string; muted: number; asked: number };

/** Who wants a song, and whose words go with it. */
type Crowd = { voters: VoteRow[]; lead: VoteRow | undefined; writer: VoteRow | undefined; words: Words };

/** What the DJ's last tap changed, so it can be taken back. */
type Before = Pick<SongRow, 'id' | 'status' | 'line_order' | 'needs_file' | 'changed_at'>;

const FLUSH_MS = 200;
const ONLINE_MS = 3000;
const REACT_MS = 400;
/** An upload nobody claimed after this long is a leftover. */
const STRAY_MS = 3_600_000;
/** For a song whose length nobody knows. */
const USUAL_SECONDS = 10 * 60;
/** How far past its end a song may still count as playing: room for a longer mix, or a speech in the middle. */
const FORGOTTEN_MS = 5 * 60_000;
/** Fireworks and all, a countdown is over by then. A page opened later has missed it. */
const COUNTDOWN_KEPT_MS = 60_000;
const RECAP_TOP = 5;
const ASKERS_SHOWN = 8;
const HOUR_MS = 3_600_000;
const WAITING: SongStatus[] = ['new', 'next', 'playing'];
/** Where each of the DJ's buttons puts a song. Asking for the file leaves it where it is. */
const AFTER: Record<Exclude<DjAction, 'ask-file'>, SongStatus> = { next: 'next', first: 'next', play: 'playing', done: 'played', skip: 'skipped', back: 'new' };

const SONG = 'SELECT s.*, (SELECT count(*) FROM votes v WHERE v.song_id = s.id) AS votes FROM songs s';

const CARD = 'SELECT c.*, g.muted FROM cards c JOIN guests g ON g.id = c.guest_id';

/** All the rules of a party: who may ask, what merges, what the DJ can do, and who gets told. */
export class Parties {
  readonly battles: Battles;
  readonly #db: Db;
  readonly #hub: Hub;
  readonly #catalog: Catalog;
  readonly #config: Config;
  readonly #phones: Phones;
  readonly #dirty = new Map<number, Set<number>>();
  readonly #flushes = new Map<number, NodeJS.Timeout>();
  readonly #reactions = new Map<number, number[]>();
  readonly #onlineTimers = new Map<number, NodeJS.Timeout>();
  readonly #undo = new Map<number, { song: number; before: Before[] }>();
  readonly #soon = new Map<number, NodeJS.Timeout>();
  /** The last thing the phones heard about a song, so moving it around does not buzz them again. */
  readonly #told = new Map<number, string>();
  #sweptAt = Date.now();

  constructor(db: Db, hub: Hub, catalog: Catalog, config: Config, phones: Phones) {
    this.#db = db;
    this.#hub = hub;
    this.#catalog = catalog;
    this.#config = config;
    this.#phones = phones;
    this.battles = new Battles(db, hub);
  }

  // ---------------------------------------------------------------- parties

  byCode(code: string): PartyRow {
    const row = this.#db.prepare('SELECT * FROM parties WHERE code = ?').get(code) as PartyRow | undefined;
    if (!row) throw new Refusal('not-found');
    return row;
  }

  byId(id: number): PartyRow {
    const row = this.#db.prepare('SELECT * FROM parties WHERE id = ?').get(id) as PartyRow | undefined;
    if (!row) throw new Refusal('not-found');
    return row;
  }

  /** With exactly one party running, the bare address can lead straight to it. */
  onlyLive(): PartyRow | null {
    const live = this.#db.prepare('SELECT * FROM parties WHERE ends_at > ? LIMIT 2').all(Date.now()) as PartyRow[];
    return live.length === 1 ? (live[0] ?? null) : null;
  }

  view(party: PartyRow): Party {
    return {
      code: party.code,
      name: party.name,
      open: party.open === 1,
      ended: party.ends_at <= Date.now(),
      endsAt: party.ends_at,
      cooldownMin: party.cooldown_min,
      maxUploadMb: this.#config.maxUploadMb,
      sponsors: this.#sponsors(party.id),
      countdown:
        party.countdown_at !== null && party.countdown_at + COUNTDOWN_KEPT_MS > Date.now()
          ? { at: party.countdown_at, kind: party.countdown_kind, text: party.countdown_text }
          : null,
      battles: party.battles === 1,
      recap: party.recap === 1,
      breaks: party.breaks === 1,
      backAt: backAt(party),
      online: this.#hub.online(party.id),
    };
  }

  #sponsors(partyId: number): Sponsor[] {
    const rows = this.#db.prepare('SELECT name, line, url, logo FROM sponsors WHERE party_id = ? ORDER BY place').all(partyId) as Sponsor[];
    return rows.map((row) => ({ ...row }));
  }

  /** Name, code and end, and then everything that can also be changed later. All of it, or no party at all. */
  create(input: Record<string, unknown>): PartyRow {
    const name = cleanText(input.name, LIMITS.partyName);
    if (!name) throw new Refusal('bad-request');
    const now = Date.now();
    const code = input.code ? checkCode(input.code) : this.#freeCode();
    if (this.#db.prepare('SELECT 1 FROM parties WHERE code = ?').get(code)) throw new Refusal('code-taken');
    return transaction(this.#db, () => {
      const { lastInsertRowid } = this.#db
        .prepare('INSERT INTO parties (code, name, dj_key, created_at, ends_at) VALUES (?, ?, ?, ?, ?)')
        .run(code, name, randomKey(), now, checkEnd(input.endsAt) ?? now + 24 * HOUR_MS);
      return this.#write(this.byId(Number(lastInsertRowid)), input);
    });
  }

  #freeCode(): string {
    for (;;) {
      const code = randomCode();
      if (!this.#db.prepare('SELECT 1 FROM parties WHERE code = ?').get(code)) return code;
    }
  }

  update(id: number, input: Record<string, unknown>): PartyRow {
    const now = transaction(this.#db, () => this.#write(this.byId(id), input));
    this.#tellParty(id);
    return now;
  }

  /** Changes what the input names and leaves the rest. */
  #write(party: PartyRow, input: Record<string, unknown>): PartyRow {
    const tick = (value: unknown, before: number): number => (typeof value === 'boolean' ? Number(value) : before);
    const countdown = input.countdown === undefined ? null : checkCountdown(input.countdown);
    this.#db
      .prepare(
        `UPDATE parties SET name = ?, open = ?, cooldown_min = ?, ends_at = ?, battles = ?, recap = ?, breaks = ?,
           countdown_at = ?, countdown_kind = ?, countdown_text = ? WHERE id = ?`,
      )
      .run(
        input.name === undefined ? party.name : cleanText(input.name, LIMITS.partyName) || party.name,
        tick(input.open, party.open),
        typeof input.cooldownMin === 'number' ? clamp(Math.round(input.cooldownMin), 0, 120) : party.cooldown_min,
        checkEnd(input.endsAt) ?? party.ends_at,
        tick(input.battles, party.battles),
        tick(input.recap, party.recap),
        tick(input.breaks, party.breaks),
        countdown ? countdown.at : party.countdown_at,
        countdown ? countdown.kind : party.countdown_kind,
        countdown ? countdown.text : party.countdown_text,
        party.id,
      );
    if (input.sponsors !== undefined) this.#writeSponsors(party.id, checkSponsors(input.sponsors));
    return this.byId(party.id);
  }

  #writeSponsors(partyId: number, sponsors: Sponsor[]): void {
    this.#db.prepare('DELETE FROM sponsors WHERE party_id = ?').run(partyId);
    const add = this.#db.prepare('INSERT INTO sponsors (party_id, place, name, line, url, logo) VALUES (?, ?, ?, ?, ?, ?)');
    const known = this.#db.prepare('SELECT 1 FROM logos WHERE id = ?');
    sponsors.forEach(({ name, line, url, logo }, place) => {
      if (logo && !known.get(logo)) throw new Refusal('bad-request');
      add.run(partyId, place, name, line, url, logo);
    });
  }

  /** Keeps a sponsor's picture and answers with its name. The party it is for may not be made yet. */
  addLogo(bytes: Uint8Array): string {
    const mime = pictureType(bytes);
    if (!mime) throw new Refusal('bad-request');
    const id = createHash('sha256').update(bytes).digest('hex').slice(0, 32);
    this.#db.prepare('DELETE FROM logos WHERE added_at < ? AND id NOT IN (SELECT logo FROM sponsors)').run(Date.now() - 24 * HOUR_MS);
    this.#db.prepare('INSERT INTO logos (id, mime, bytes, added_at) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET added_at = excluded.added_at').run(id, mime, bytes, Date.now());
    return id;
  }

  logo(id: string): { mime: string; bytes: Uint8Array } {
    const row = this.#db.prepare('SELECT mime, bytes FROM logos WHERE id = ?').get(id) as { mime: string; bytes: Uint8Array } | undefined;
    if (!row) throw new Refusal('not-found');
    return row;
  }

  /** No new requests for this many minutes. Zero means the DJ is back. Votes go on, and so does everything else. */
  takeBreak(party: PartyRow, minutes: unknown): void {
    if (typeof minutes !== 'number' || !(minutes >= 0 && minutes <= LIMITS.breakMin)) throw new Refusal('bad-request');
    if (minutes && !party.breaks) throw new Refusal('forbidden');
    this.#db.prepare('UPDATE parties SET back_at = ? WHERE id = ?').run(minutes ? Date.now() + minutes * 60_000 : null, party.id);
    this.#tellParty(party.id);
  }

  newDjKey(id: number): PartyRow {
    this.#db.prepare('UPDATE parties SET dj_key = ? WHERE id = ?').run(randomKey(), id);
    // A page that is already open must not keep reading along.
    for (const client of this.#hub.room(id)) if (client.role === 'dj') client.close();
    return this.byId(id);
  }

  async end(id: number): Promise<void> {
    this.#db.prepare('UPDATE parties SET ends_at = ? WHERE id = ? AND ends_at > ?').run(Date.now(), id, Date.now());
    this.#tellParty(id);
    this.#sayGoodbye(id);
    await this.#dropFiles(id);
  }

  async remove(id: number): Promise<void> {
    await this.#dropFiles(id);
    this.#db.prepare('DELETE FROM parties WHERE id = ?').run(id);
    for (const client of this.#hub.room(id)) client.close();
  }

  adminList(): AdminParty[] {
    const rows = this.#db
      .prepare(
        `SELECT p.*,
           (SELECT count(*) FROM songs WHERE party_id = p.id) AS songs,
           (SELECT count(*) FROM guests WHERE party_id = p.id) AS guests,
           (SELECT count(*) FROM votes v JOIN songs s ON s.id = v.song_id WHERE s.party_id = p.id) AS votes,
           (SELECT coalesce(sum(bytes), 0) FROM files WHERE party_id = p.id) AS bytes
         FROM parties p ORDER BY p.created_at DESC`,
      )
      .all() as (PartyRow & { songs: number; guests: number; votes: number; bytes: number })[];
    return rows.map((row) => ({
      ...this.view(row),
      id: row.id,
      djKey: row.dj_key,
      createdAt: row.created_at,
      songs: row.songs,
      guests: row.guests,
      votes: row.votes,
      filesMb: Math.round(row.bytes / 1e6),
    }));
  }

  /** The night as the guests get to see it afterwards. Songs nobody but the DJ knew about stay out of it. */
  recap(party: PartyRow): Recap {
    if (!party.recap || party.ends_at > Date.now()) throw new Refusal('not-found');
    const rows = (this.#db.prepare(`${SONG} WHERE s.party_id = ?`).all(party.id) as SongRow[]).filter(isPublic);
    const { guests } = this.#db
      .prepare('SELECT count(DISTINCT v.guest_id) AS guests FROM votes v JOIN songs s ON s.id = v.song_id WHERE s.party_id = ?')
      .get(party.id) as { guests: number };
    // The song that was on when the party ended has played too.
    const played = rows.filter((row) => row.status === 'played' || row.status === 'playing').sort((a, b) => a.changed_at - b.changed_at);
    const top = [...rows].sort((a, b) => b.votes - a.votes || a.asked_at - b.asked_at).slice(0, RECAP_TOP);
    return {
      played: played.map(songView),
      top: top.map(songView),
      requests: rows.length,
      guests,
      votes: rows.reduce((sum, row) => sum + row.votes, 0),
    };
  }

  /** The recap is the last thing a phone hears about, and then its address is forgotten. */
  #sayGoodbye(partyId: number): void {
    const party = this.byId(partyId);
    if (party.recap) this.#phones.tell(this.#phones.ofParty(partyId), { kind: 'recap', code: party.code, party: party.name, song: '', tag: `recap-${partyId}` });
    this.#phones.forget(partyId);
  }

  /** Runs every little while: tells phones when a party's time is up, and clears uploads that outlived theirs. */
  async sweep(): Promise<void> {
    const now = Date.now();
    const justEnded = this.#db.prepare('SELECT id FROM parties WHERE ends_at > ? AND ends_at <= ?').all(this.#sweptAt, now) as { id: number }[];
    this.#sweptAt = now;
    for (const { id } of justEnded) {
      this.#tellParty(id);
      this.#sayGoodbye(id);
    }

    const over = this.#db
      .prepare('SELECT DISTINCT f.party_id AS id FROM files f JOIN parties p ON p.id = f.party_id WHERE p.ends_at <= ?')
      .all(now) as { id: number }[];
    for (const { id } of over) await this.#dropFiles(id);
    this.#putAwayForgotten(now);

    for (const stored of await readdir(this.#config.uploadDir)) {
      const touched = await stat(join(this.#config.uploadDir, stored)).then((file) => file.mtimeMs, () => now);
      if (now - touched > STRAY_MS) await this.dropStray(stored);
    }
  }

  /**
   * A DJ who stops pressing leaves the last song "playing" for hours. The big screen would be wrong all that time, and
   * whoever asks for the song would only add a vote to it.
   */
  #putAwayForgotten(now: number): void {
    const over = `changed_at + coalesce(seconds, ${USUAL_SECONDS}) * 1000`;
    const put = this.#db
      .prepare(`UPDATE songs SET status = 'played', changed_at = ${over} WHERE status = 'playing' AND ${over} < ? RETURNING id, party_id`)
      .all(now - FORGOTTEN_MS) as { id: number; party_id: number }[];
    for (const { id, party_id } of put) {
      if (this.#undo.get(party_id)?.song === id) this.#undo.delete(party_id);
      this.#touch(party_id, id);
    }
  }

  /** Removes an uploaded file, unless a request points at it. */
  async dropStray(stored: string): Promise<void> {
    if (this.#db.prepare('SELECT 1 FROM files WHERE stored = ?').get(stored)) return;
    await rm(join(this.#config.uploadDir, stored), { force: true });
  }

  async #dropFiles(partyId: number): Promise<void> {
    const files = this.#db.prepare('SELECT stored, song_id FROM files WHERE party_id = ?').all(partyId) as {
      stored: string;
      song_id: number;
    }[];
    if (files.length === 0) return;
    for (const { stored } of files) await rm(join(this.#config.uploadDir, stored), { force: true });
    this.#db.prepare('DELETE FROM files WHERE party_id = ?').run(partyId);
    for (const file of files) this.#touch(partyId, file.song_id);
    log.info('files-dropped', { partyId, count: files.length });
  }

  // ----------------------------------------------------------------- guests

  guest(party: PartyRow, token: string): GuestRow {
    const hash = sha256(token);
    const find = () => this.#db.prepare('SELECT * FROM guests WHERE party_id = ? AND token_hash = ?').get(party.id, hash) as GuestRow | undefined;
    const known = find();
    if (known) return known;
    this.#db.prepare('INSERT INTO guests (party_id, token_hash, created_at) VALUES (?, ?, ?)').run(party.id, hash, Date.now());
    return find() as GuestRow;
  }

  me(party: PartyRow, guest: GuestRow): Me {
    const votes = this.#db.prepare('SELECT song_id, asked FROM votes WHERE guest_id = ?').all(guest.id) as {
      song_id: number;
      asked: number;
    }[];
    return {
      name: guest.name,
      nextAskAt: this.#nextAskAt(party, guest),
      muted: guest.muted === 1,
      mine: Object.fromEntries(votes.map((v) => [v.song_id, v.asked ? 'asked' : 'voted'])),
    };
  }

  #nextAskAt(party: PartyRow, guest: GuestRow): number {
    const at = guest.last_ask_at + party.cooldown_min * 60_000;
    return at > Date.now() ? at : 0;
  }

  // --------------------------------------------------------------- requests

  /** Checks whether this guest may ask at all, before anything slow or large happens. */
  checkMayAsk(party: PartyRow, guest: GuestRow): void {
    this.checkWelcome(party, guest);
    if (!party.open) throw new Refusal('closed');
    const back = backAt(party);
    if (back) throw new Refusal('break', back);
  }

  /** While requests are paused, a guest may still send a file the DJ asked for. */
  checkWelcome(party: PartyRow, guest: GuestRow): void {
    if (party.ends_at <= Date.now()) throw new Refusal('ended');
    if (guest.muted) throw new Refusal('muted');
  }

  /** Both rows as they are now. Looking a song up or sending a file takes a while, and things change meanwhile. */
  fresh(party: PartyRow, guest: GuestRow): { party: PartyRow; guest: GuestRow } {
    return { party: this.byId(party.id), guest: this.#db.prepare('SELECT * FROM guests WHERE id = ?').get(guest.id) as GuestRow };
  }

  checkCooldown(party: PartyRow, guest: GuestRow): void {
    const nextAt = this.#nextAskAt(party, guest);
    if (nextAt) throw new Refusal('cooldown', nextAt);
  }

  /** A new request, or one more vote if the song is already waiting. */
  ask(
    partyBefore: PartyRow,
    guestBefore: GuestRow,
    input: { track: Track; kind: SongKind; typed: boolean; name: unknown; note: unknown; color: unknown },
  ): AskResult {
    const { party, guest } = this.fresh(partyBefore, guestBefore);
    this.checkMayAsk(party, guest);
    const { track, kind, typed } = input;
    const note = cleanText(input.note, LIMITS.note);
    const now = Date.now();

    const { id, merged } = transaction(this.#db, () => {
      this.#rename(guest, input.name);
      const key = keyOf(track, kind);
      const waiting = this.#db
        .prepare(`SELECT id FROM songs WHERE party_id = ? AND song_key = ? AND status IN ('new', 'next', 'playing')`)
        .get(party.id, key) as { id: number } | undefined;
      if (waiting) {
        this.#addVote(waiting.id, guest.id, { asked: false, note });
        return { id: waiting.id, merged: true };
      }
      this.checkCooldown(party, guest);
      const { lastInsertRowid } = this.#db
        .prepare(
          `INSERT INTO songs (party_id, guest_id, song_key, kind, title, artist, cover, seconds, source, source_id, link, host, color, public, asked_at, changed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          party.id,
          guest.id,
          key,
          kind,
          track.title,
          track.artist,
          track.cover,
          track.seconds,
          track.source === 'link' ? null : track.source,
          track.source === 'link' ? null : track.id,
          track.link,
          track.host,
          this.#color(party.id, input.color),
          Number(!typed),
          now,
          now,
        );
      const songId = Number(lastInsertRowid);
      this.#addVote(songId, guest.id, { asked: true, note });
      this.#db.prepare('UPDATE guests SET last_ask_at = ? WHERE id = ?').run(now, guest.id);
      guest.last_ask_at = now;
      return { id: songId, merged: false };
    });

    this.#touch(party.id, id);
    if (!merged && track.source === 'deezer') {
      this.#findTempo(party.id, id, track.id).catch((error) => log.warn('tempo-failed', { message: String(error) }));
    }
    return { song: songView(this.#song(party.id, id)), merged, nextAskAt: this.#nextAskAt(party, guest) };
  }

  #color(partyId: number, wanted: unknown): number {
    if (Number.isInteger(wanted) && (wanted as number) >= 0 && (wanted as number) < TAPE_COLORS) return wanted as number;
    const { count } = this.#db.prepare('SELECT count(*) AS count FROM songs WHERE party_id = ?').get(partyId) as { count: number };
    return (count * 3) % TAPE_COLORS;
  }

  #rename(guest: GuestRow, value: unknown): void {
    const name = cleanText(value, LIMITS.name);
    if (!name || name === guest.name) return;
    this.#db.prepare('UPDATE guests SET name = ? WHERE id = ?').run(name, guest.id);
    guest.name = name;
  }

  #addVote(songId: number, guestId: number, { asked, note }: { asked: boolean; note: string }): void {
    this.#db
      .prepare(
        `INSERT INTO votes (song_id, guest_id, asked, note, created_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET note = CASE WHEN excluded.note = '' THEN note ELSE excluded.note END`,
      )
      .run(songId, guestId, Number(asked), note, Date.now());
  }

  async #findTempo(partyId: number, songId: number, trackId: string): Promise<void> {
    const bpm = await this.#catalog.bpm(trackId);
    if (!bpm) return;
    this.#db.prepare('UPDATE songs SET bpm = ? WHERE id = ?').run(bpm, songId);
    this.#touch(partyId, songId);
  }

  vote(party: PartyRow, guest: GuestRow, songId: number, on: boolean): void {
    if (party.ends_at <= Date.now()) throw new Refusal('ended');
    if (guest.muted) throw new Refusal('muted');
    const song = this.#song(party.id, songId);
    if (!WAITING.includes(song.status)) throw new Refusal('not-found');
    if (!isPublic(song) && !this.#hasVoted(songId, guest.id)) throw new Refusal('not-found');
    if (on) this.#addVote(songId, guest.id, { asked: false, note: '' });
    else this.#db.prepare('DELETE FROM votes WHERE song_id = ? AND guest_id = ? AND asked = 0').run(songId, guest.id);
    this.#touch(party.id, songId);
  }

  /**
   * Takes back a request the DJ has not picked up, and says when this guest may ask again. Other people's votes
   * keep the song alive, and then the turn stays used: the DJ still has the song on the list.
   */
  async cancel(party: PartyRow, guest: GuestRow, songId: number): Promise<number> {
    const song = this.#song(party.id, songId);
    if (song.guest_id !== guest.id || song.status !== 'new') throw new Refusal('forbidden');
    const files = this.#files(songId);
    const gone = transaction(this.#db, () => {
      this.#db.prepare('DELETE FROM votes WHERE song_id = ? AND guest_id = ?').run(songId, guest.id);
      // Nor does a song leave in the middle of its battle.
      const left = this.battles.holds(party.id, songId) || this.#db.prepare('SELECT 1 FROM votes WHERE song_id = ? LIMIT 1').get(songId);
      if (left) this.#db.prepare('UPDATE songs SET guest_id = NULL WHERE id = ?').run(songId);
      else {
        this.#db.prepare('DELETE FROM songs WHERE id = ?').run(songId);
        // An older request does not give back the turn that a newer one used.
        this.#db.prepare('UPDATE guests SET last_ask_at = 0 WHERE id = ? AND last_ask_at = ?').run(guest.id, song.asked_at);
      }
      return !left;
    });
    if (gone) {
      for (const file of files) await rm(join(this.#config.uploadDir, file.stored), { force: true });
      this.#broadcast(party.id, () => frame({ type: 'songs', up: [], gone: [songId] } satisfies LiveMessage<Song>));
    } else this.#touch(party.id, songId);
    const now = this.fresh(party, guest);
    return this.#nextAskAt(now.party, now.guest);
  }

  // ------------------------------------------------------------------ cards

  /** A greeting card for the big screen. It waits until the DJ says yes. */
  sendCard(party: PartyRow, guestBefore: GuestRow, input: { design?: unknown; to?: unknown; text?: unknown; from?: unknown }): Card {
    const { party: now, guest } = this.fresh(party, guestBefore);
    this.checkMayAsk(now, guest);
    const design = CARD_DESIGNS.find((one) => one === input.design);
    const text = cleanText(input.text, LIMITS.cardText);
    if (!design || !text) throw new Refusal('bad-request');
    if (this.#db.prepare(`SELECT 1 FROM cards WHERE guest_id = ? AND status = 'new'`).get(guest.id)) throw new Refusal('card-waiting');
    const from = cleanText(input.from, LIMITS.name);
    const at = Date.now();
    const { lastInsertRowid } = this.#db
      .prepare('INSERT INTO cards (party_id, guest_id, design, to_name, text, from_name, sent_at, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(party.id, guest.id, design, cleanText(input.to, LIMITS.name), text, from, at, at);
    const card = this.#card(party.id, Number(lastInsertRowid));
    this.#tellCard(card);
    return cardView(card);
  }

  /** The writer changes their mind before the DJ has decided. */
  cancelCard(party: PartyRow, guest: GuestRow, cardId: number): void {
    const card = this.#card(party.id, cardId);
    if (card.guest_id !== guest.id || card.status !== 'new') throw new Refusal('forbidden');
    this.#db.prepare('DELETE FROM cards WHERE id = ?').run(cardId);
    const message = frame({ type: 'cards', up: [], gone: [cardId] } satisfies LiveMessage<Song>);
    for (const client of this.#hub.room(party.id)) if (client.role === 'dj' || client.guestId === guest.id) client.send(message);
  }

  /** Says how many big screens got it. With none open the card keeps waiting, so nobody's greeting is lost. */
  actCard(party: PartyRow, cardId: number, action: CardAction): number {
    this.#card(party.id, cardId);
    const screens = this.#hub.screens(party.id);
    if (action === 'show' && screens.length === 0) return 0;
    this.#db.prepare('UPDATE cards SET status = ?, changed_at = ? WHERE id = ?').run(action === 'show' ? 'shown' : 'skipped', Date.now(), cardId);
    const now = this.#card(party.id, cardId);
    this.#tellCard(now);
    if (action === 'show') {
      this.#toScreens(party.id, cardView(now));
      this.#phones.tell([now.guest_id], { kind: 'card', code: party.code, party: party.name, song: '', tag: `card-${cardId}` });
    }
    return screens.length;
  }

  /** Words from the DJ on the big screen. Says how many screens got them. */
  say(party: PartyRow, input: { kind?: unknown; text?: unknown }): number {
    const kind = SAYINGS.find((one) => one === input.kind);
    const text = kind === 'own' ? cleanText(input.text, LIMITS.sayText) : '';
    if (!kind || (kind === 'own' && !text)) throw new Refusal('bad-request');
    const message = frame({ type: 'say', say: { kind, text } satisfies Saying } satisfies LiveMessage<Song>);
    const screens = this.#hub.screens(party.id);
    for (const client of screens) client.send(message);
    return screens.length;
  }

  clearScreen(party: PartyRow): void {
    this.#toScreens(party.id, null);
  }

  #toScreens(partyId: number, card: Card | null): void {
    const message = frame({ type: 'card', card } satisfies LiveMessage<Song>);
    for (const client of this.#hub.screens(partyId)) client.send(message);
  }

  #card(partyId: number, cardId: number): CardRow {
    const row = this.#db.prepare(`${CARD} WHERE c.id = ? AND c.party_id = ?`).get(cardId, partyId) as CardRow | undefined;
    if (!row) throw new Refusal('not-found');
    return row;
  }

  #cardsFor(party: PartyRow, client: Client): Card[] {
    if (client.role === 'dj') {
      return (this.#db.prepare(`${CARD} WHERE c.party_id = ? ORDER BY c.id`).all(party.id) as CardRow[]).map(djCardView);
    }
    if (client.role === 'screen' || client.guestId === null) return [];
    return (this.#db.prepare(`${CARD} WHERE c.guest_id = ? ORDER BY c.id`).all(client.guestId) as CardRow[]).map(cardView);
  }

  /** Goes to the DJ and to the phone that wrote it, and to nobody else. */
  #tellCard(row: CardRow): void {
    for (const client of this.#hub.room(row.party_id)) {
      if (client.role === 'dj') client.send(frame({ type: 'cards', up: [djCardView(row)], gone: [] } satisfies LiveMessage<Song>));
      else if (client.role === 'guest' && client.guestId === row.guest_id) client.send(frame({ type: 'cards', up: [cardView(row)], gone: [] } satisfies LiveMessage<Song>));
    }
  }

  // ------------------------------------------------------------------ files

  /** Room left for this party's uploads, in bytes. */
  spaceLeft(party: PartyRow): number {
    const { used } = this.#db.prepare('SELECT coalesce(sum(bytes), 0) AS used FROM files WHERE party_id = ?').get(party.id) as { used: number };
    return this.#config.maxPartyMb * 1_000_000 - used;
  }

  /** True when this exact upload already arrived, which happens when a phone retries on a bad connection. */
  hasFile(party: PartyRow, fileId: string): FileRow | undefined {
    return this.#db.prepare('SELECT * FROM files WHERE id = ? AND party_id = ?').get(fileId, party.id) as FileRow | undefined;
  }

  addFile(party: PartyRow, guest: GuestRow, songId: number, fileId: string, got: Received): void {
    this.#db
      .prepare(
        `INSERT INTO files (id, party_id, song_id, guest_id, stored, ext, mime, bytes, kbps, lossless, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(fileId, party.id, songId, guest.id, got.stored, got.ext, got.mime, got.bytes, got.kbps, Number(got.lossless), Date.now());
    this.#db.prepare('UPDATE songs SET needs_file = 0, seconds = coalesce(seconds, ?) WHERE id = ?').run(got.seconds, songId);
    this.#touch(party.id, songId);
  }

  /** A waiting song this guest wants, and so may send the file for. */
  wantsFileFrom(party: PartyRow, guest: GuestRow, songId: number): SongRow {
    const song = this.#song(party.id, songId);
    if (!WAITING.includes(song.status) || !this.#hasVoted(songId, guest.id)) throw new Refusal('not-found');
    return song;
  }

  songResult(party: PartyRow, guest: GuestRow, songId: number): AskResult {
    return { song: songView(this.#song(party.id, songId)), merged: true, nextAskAt: this.#nextAskAt(party, guest) };
  }

  fileSaved(party: PartyRow, fileId: string): void {
    const file = this.hasFile(party, fileId);
    if (!file) throw new Refusal('not-found');
    this.#db.prepare('UPDATE files SET saved_at = coalesce(saved_at, ?) WHERE id = ?').run(Date.now(), fileId);
    this.#touch(party.id, file.song_id);
  }

  downloadName(file: FileRow): string {
    const song = this.#db.prepare('SELECT title, artist FROM songs WHERE id = ?').get(file.song_id) as { title: string; artist: string };
    return safeFileName(song.artist, song.title, file.ext);
  }

  #files(songId: number): FileRow[] {
    return this.#db.prepare('SELECT * FROM files WHERE song_id = ? ORDER BY lossless DESC, kbps DESC').all(songId) as FileRow[];
  }

  // -------------------------------------------------------------------- DJ

  act(party: PartyRow, songId: number, action: DjAction): void {
    const song = this.#song(party.id, songId);
    // A second press changes nothing, so it must not take the place of the press that undo is for.
    if (action !== 'ask-file' && action !== 'first' && AFTER[action] === song.status) return;
    const now = Date.now();
    const playing = this.#db.prepare(`SELECT * FROM songs WHERE party_id = ? AND status = 'playing'`).get(party.id) as SongRow | undefined;
    const before: Before[] = [song, ...(action === 'play' && playing && playing.id !== song.id ? [playing] : [])];

    const set = (status: SongStatus, order = song.line_order) =>
      this.#db
        .prepare('UPDATE songs SET status = ?, line_order = ?, changed_at = ? WHERE id = ?')
        .run(status, order, now, song.id);

    const returns = !WAITING.includes(song.status) && action !== 'done' && action !== 'skip' && action !== 'ask-file';
    if (returns) this.#checkNoTwin(party.id, song);

    transaction(this.#db, () => {
      if (action !== 'ask-file' && isLinedUp(AFTER[action]) && !isLinedUp(song.status)) this.#keepWords(song);
      switch (action) {
        case 'next':
          return set('next', this.#edge(party.id, 'max') + 1);
        case 'first':
          return set('next', this.#edge(party.id, 'min') - 1);
        case 'play':
          if (playing && playing.id !== song.id) {
            this.#db.prepare(`UPDATE songs SET status = 'played', changed_at = ? WHERE id = ?`).run(now, playing.id);
          }
          return set('playing');
        case 'done':
          return set('played');
        case 'skip':
          return set('skipped');
        case 'back':
          return set('new');
        case 'ask-file':
          return this.#db.prepare('UPDATE songs SET needs_file = 1 - needs_file WHERE id = ?').run(song.id);
      }
    });
    this.#undo.set(party.id, {
      song: song.id,
      before: before.map(({ id, status, line_order, needs_file, changed_at }) => ({ id, status, line_order, needs_file, changed_at })),
    });
    for (const { id } of before) this.#touch(party.id, id);
    this.#tellSoon(party, song.id);
  }

  /** Buzzes everyone who wants the song, unless the DJ takes the press back or has already gone a step further. */
  #tellSoon(party: PartyRow, songId: number): void {
    clearTimeout(this.#soon.get(songId));
    const kindNow = (song: SongRow | undefined) =>
      !song ? null : song.status === 'playing' ? 'playing' : song.needs_file && song.status !== 'played' && song.status !== 'skipped' ? 'needs-file' : song.status === 'next' ? 'next' : null;
    const timer = setTimeout(() => {
      this.#soon.delete(songId);
      const song = this.#db.prepare(`${SONG} WHERE s.id = ?`).get(songId) as SongRow | undefined;
      const kind = kindNow(song);
      if (!song || !kind || this.#told.get(songId) === kind) return;
      this.#told.set(songId, kind);
      const wanting = this.#voters(songId).filter((vote) => !vote.muted).map((vote) => vote.guest_id);
      this.#phones.tell(wanting, { kind, code: party.code, party: party.name, song: song.title, tag: `song-${songId}` });
    }, this.#config.pushDelayMs);
    timer.unref();
    this.#soon.set(songId, timer);
  }

  /** From here on the whole room reads the words, so they stay as the DJ sees them now. */
  #keepWords(song: SongRow): void {
    const { lead, writer, words } = this.#crowd(song);
    this.#db.prepare(`UPDATE votes SET shown_name = '', shown_note = '' WHERE song_id = ?`).run(song.id);
    if (lead) this.#db.prepare('UPDATE votes SET shown_name = ? WHERE song_id = ? AND guest_id = ?').run(words.by, song.id, lead.guest_id);
    if (writer) this.#db.prepare('UPDATE votes SET shown_note = ? WHERE song_id = ? AND guest_id = ?').run(words.note, song.id, writer.guest_id);
  }

  /**
   * Takes back the DJ's last tap, including the song that tap pushed off the deck. With two pages open the last tap
   * can be the other page's, so a page says which song it means and is refused when it is too late for that one.
   */
  undo(party: PartyRow, songId?: unknown): void {
    const last = this.#undo.get(party.id);
    if (!last || (songId !== undefined && songId !== last.song)) throw new Refusal('not-found');
    const { before } = last;
    for (const song of before) if (WAITING.includes(song.status)) this.#checkNoTwin(party.id, this.#song(party.id, song.id));
    this.#undo.delete(party.id);
    transaction(this.#db, () => {
      // The song that should be playing comes last, so two never play at once.
      const order = [...before].sort((a, b) => Number(a.status === 'playing') - Number(b.status === 'playing'));
      for (const song of order) {
        this.#db
          .prepare('UPDATE songs SET status = ?, line_order = ?, needs_file = ?, changed_at = ? WHERE id = ? AND party_id = ?')
          .run(song.status, song.line_order, song.needs_file, song.changed_at, song.id, party.id);
      }
    });
    for (const { id } of before) this.#touch(party.id, id);
  }

  /** The DJ can change these without the admin password. A party that runs late gets one more hour at a time. */
  djSettings(party: PartyRow, input: { open?: unknown; cooldownMin?: unknown; longer?: unknown }): void {
    const endsAt = input.longer === true ? Math.max(Date.now(), party.ends_at) + HOUR_MS : undefined;
    this.update(party.id, { open: input.open, cooldownMin: input.cooldownMin, endsAt });
  }

  /** Counts down to a time, or from this many seconds by the server's clock. With neither, there is no countdown. */
  setCountdown(party: PartyRow, input: { at?: unknown; seconds?: unknown; kind?: unknown; text?: unknown }): void {
    const { seconds, kind, text } = input;
    if (seconds !== undefined && !(typeof seconds === 'number' && seconds >= 5 && seconds <= 3600)) throw new Refusal('bad-request');
    const at = typeof seconds === 'number' ? Date.now() + seconds * 1000 : input.at;
    this.update(party.id, { countdown: at === undefined ? null : { at, kind, text } });
  }

  /** Two waiting songs against each other. Picking them is the DJ's approval, so everyone may read their names. */
  startBattle(party: PartyRow, songs: unknown): void {
    if (party.ends_at <= Date.now()) throw new Refusal('ended');
    if (!party.battles) throw new Refusal('forbidden');
    const [a, b] = Array.isArray(songs) ? songs.map((song) => this.#song(party.id, Number(song))) : [];
    if (!a || !b || a.id === b.id || !WAITING.includes(a.status) || !WAITING.includes(b.status)) throw new Refusal('bad-request');
    this.battles.start(party.id, a.id, b.id);
  }

  mute(party: PartyRow, guestId: number, on: boolean): void {
    this.#db.prepare('UPDATE guests SET muted = ? WHERE id = ? AND party_id = ?').run(Number(on), guestId, party.id);
    const songs = this.#db.prepare('SELECT DISTINCT song_id AS id FROM votes WHERE guest_id = ?').all(guestId) as { id: number }[];
    for (const { id } of songs) this.#touch(party.id, id);
    const cards = this.#db.prepare(`${CARD} WHERE c.guest_id = ? AND c.party_id = ?`).all(guestId, party.id) as CardRow[];
    for (const card of cards) this.#tellCard(card);
  }

  previewSource(party: PartyRow, songId: number): { source: string | null; sourceId: string | null; link: string | null; file: FileRow | undefined } {
    const song = this.#song(party.id, songId);
    return { source: song.source, sourceId: song.source_id, link: song.link, file: this.#files(songId)[0] };
  }

  #edge(partyId: number, which: 'min' | 'max'): number {
    const row = this.#db
      .prepare(`SELECT ${which}(line_order) AS edge FROM songs WHERE party_id = ? AND status = 'next'`)
      .get(partyId) as { edge: number | null };
    return row.edge ?? 0;
  }

  /** A song that left the list cannot come back while someone else's request for it is waiting. */
  #checkNoTwin(partyId: number, song: SongRow): void {
    const twin = this.#db
      .prepare(`SELECT 1 FROM songs WHERE party_id = ? AND song_key = ? AND id <> ? AND status IN ('new', 'next', 'playing')`)
      .get(partyId, song.song_key, song.id);
    if (twin) throw new Refusal('bad-request');
  }

  #song(partyId: number, songId: number): SongRow {
    const row = this.#db.prepare(`${SONG} WHERE s.id = ? AND s.party_id = ?`).get(songId, partyId) as SongRow | undefined;
    if (!row) throw new Refusal('not-found');
    return row;
  }

  #hasVoted(songId: number, guestId: number): boolean {
    return Boolean(this.#db.prepare('SELECT 1 FROM votes WHERE song_id = ? AND guest_id = ?').get(songId, guestId));
  }

  #voters(songId: number): VoteRow[] {
    return this.#db
      .prepare(
        `SELECT v.guest_id, g.name, v.note, v.shown_name, v.shown_note, g.muted, v.asked FROM votes v JOIN guests g ON g.id = v.guest_id
         WHERE v.song_id = ? ORDER BY v.asked DESC, v.created_at`,
      )
      .all(songId) as VoteRow[];
  }

  /**
   * The words that go with a song are the first name and the first dedication from people the DJ has not muted. Once
   * the DJ has picked the song they are the ones kept at that moment, so nobody can put new ones on the big screen.
   */
  #crowd(song: SongRow): Crowd {
    const kept = isLinedUp(song.status);
    const nameOf = (vote: VoteRow): string => (kept ? vote.shown_name : vote.name);
    const noteOf = (vote: VoteRow): string => (kept ? vote.shown_note : vote.note);
    const voters = this.#voters(song.id);
    const heard = voters.filter((vote) => !vote.muted);
    const lead = heard.find(nameOf);
    const writer = heard.find(noteOf);
    const words = { by: lead ? nameOf(lead) : '', more: lead ? heard.length - 1 : 0, note: writer ? noteOf(writer) : '' };
    return { voters, lead, writer, words };
  }

  // ----------------------------------------------------------- live updates

  /** Stops the clocks. Phones that are still connected come back to a fresh list. */
  close(): void {
    for (const timer of [...this.#flushes.values(), ...this.#onlineTimers.values(), ...this.#soon.values()]) clearTimeout(timer);
    this.battles.close();
  }

  /** The full list a page gets when it connects. */
  greet(party: PartyRow, client: Client, guest: GuestRow | null): void {
    const rows = this.#db.prepare(`${SONG} WHERE s.party_id = ? ORDER BY s.id`).all(party.id) as SongRow[];
    const mine = guest ? this.me(party, guest) : null;
    const songs = rows.flatMap((row): Song[] => {
      if (client.role === 'dj') return [this.#djView(row)];
      if (client.role === 'screen') return onScreen(row) ? [this.#screenView(row)] : [];
      return mine?.mine[row.id] || isPublic(row) ? [songView(row)] : [];
    });
    client.send(frame({ type: 'hello', party: this.view(party), songs, cards: this.#cardsFor(party, client), battle: this.battles.current(party.id, client.guestId), me: mine, now: Date.now() } satisfies LiveMessage<Song>));
    this.#countOnline(party.id);
  }

  countOnline(partyId: number): void {
    this.#countOnline(partyId);
  }

  #touch(partyId: number, songId: number): void {
    const dirty = this.#dirty.get(partyId) ?? new Set<number>();
    dirty.add(songId);
    this.#dirty.set(partyId, dirty);
    if (this.#flushes.has(partyId)) return;
    this.#flushes.set(partyId, setTimeout(() => this.#flush(partyId), FLUSH_MS));
  }

  /** Sends what changed since the last flush. Votes that arrive together travel together. */
  #flush(partyId: number): void {
    this.#flushes.delete(partyId);
    const ids = this.#dirty.get(partyId) ?? new Set<number>();
    this.#dirty.delete(partyId);
    const changed = [...ids].flatMap((id) => {
      const row = this.#db.prepare(`${SONG} WHERE s.id = ?`).get(id) as SongRow | undefined;
      return row ? [{ row, voters: new Set(this.#voters(id).map((v) => v.guest_id)) }] : [];
    });
    if (changed.length === 0) return;

    const forDj = once(() => frame({ type: 'songs', up: changed.map(({ row }) => this.#djView(row)), gone: [] }));
    const forScreen = once(() => {
      const up = changed.filter(({ row }) => onScreen(row)).map(({ row }) => this.#screenView(row));
      const gone = changed.filter(({ row }) => !onScreen(row)).map(({ row }) => row.id);
      return frame({ type: 'songs', up, gone });
    });
    const forGuest = (guestId: number | null) => {
      const up = changed.filter(({ row, voters }) => isPublic(row) || (guestId !== null && voters.has(guestId)));
      const gone = changed.filter((song) => !up.includes(song)).map(({ row }) => row.id);
      return frame({ type: 'songs', up: up.map(({ row }) => songView(row)), gone });
    };
    this.#broadcast(partyId, (client) =>
      client.role === 'dj' ? forDj() : client.role === 'screen' ? forScreen() : forGuest(client.guestId),
    );
  }

  #broadcast(partyId: number, message: (client: Client) => string): void {
    for (const client of this.#hub.room(partyId)) client.send(message(client));
  }

  #tellParty(partyId: number): void {
    const message = frame({ type: 'party', party: this.view(this.byId(partyId)) } satisfies LiveMessage<Song>);
    this.#broadcast(partyId, () => message);
  }

  #countOnline(partyId: number): void {
    if (this.#onlineTimers.has(partyId)) return;
    const timer = setTimeout(() => {
      this.#onlineTimers.delete(partyId);
      if (this.#hub.room(partyId).size === 0) return;
      try {
        this.#tellParty(partyId);
      } catch (error) {
        if (!(error instanceof Refusal)) throw error;
      }
    }, ONLINE_MS);
    timer.unref();
    this.#onlineTimers.set(partyId, timer);
  }

  /** Emoji from the phones, added up and sent on to the DJ and the big screen. */
  react(party: PartyRow, counts: number[]): void {
    const waiting = this.#reactions.get(party.id);
    if (waiting) {
      counts.forEach((n, i) => (waiting[i] = (waiting[i] ?? 0) + n));
      return;
    }
    this.#reactions.set(party.id, [...counts]);
    setTimeout(() => {
      const total = this.#reactions.get(party.id) ?? REACTIONS.map(() => 0);
      this.#reactions.delete(party.id);
      const message = frame({ type: 'react', counts: total } satisfies LiveMessage<Song>);
      for (const client of this.#hub.room(party.id)) if (client.role !== 'guest') client.send(message);
    }, REACT_MS);
  }

  #screenView(row: SongRow): ScreenSong {
    return { ...songView(row), ...(isLinedUp(row.status) ? this.#crowd(row).words : { by: '', more: 0, note: '' }) };
  }

  #djView(row: SongRow): DjSong {
    const { voters, lead, writer, words } = this.#crowd(row);
    // Plain votes have nothing to mute. Someone who is muted stays here, so the DJ can take it back.
    const others = voters.filter((vote, i) => i === 0 || vote.note || vote.muted);
    const askers = [...new Set([lead, writer, ...others])]
      .filter((vote) => vote !== undefined)
      .slice(0, ASKERS_SHOWN)
      .map((vote): Asker => ({ guestId: vote.guest_id, name: vote === lead ? words.by : vote.name, muted: vote.muted === 1 }));
    const before = this.#db
      .prepare(`SELECT max(changed_at) AS at FROM songs WHERE party_id = ? AND song_key = ? AND status = 'played' AND id <> ?`)
      .get(row.party_id, row.song_key, row.id) as { at: number | null };
    const file = this.#files(row.id)[0];
    return {
      ...songView(row),
      ...words,
      kind: row.kind,
      search: [row.artist, row.title].filter(Boolean).join(' ').replace(/[()[\]"]/g, ' ').replace(/\s+/g, ' ').trim(),
      bpm: row.bpm,
      link: row.link,
      host: row.host,
      askers,
      playedBefore: before.at,
      file: file
        ? {
            id: file.id,
            name: safeFileName(row.artist, row.title, file.ext),
            bytes: file.bytes,
            kbps: file.kbps,
            lossless: file.lossless === 1,
            savedAt: file.saved_at,
          }
        : null,
    };
  }
}

/**
 * Links nobody could read all carry their site's name as a title, so the address tells them apart. WhatsApp starts
 * its file names again on every phone, so two songs called "AUD-20261225-WA0001" are told apart by the upload.
 */
const keyOf = (track: Track, kind: SongKind): string => {
  if (track.source === 'link' && track.title === track.host) return `link|${track.link}`;
  if (kind === 'file' && saysNothing(track.title)) return `file|${track.id}`;
  const key = songKey(track.title, track.artist);
  return key === '|' ? track.title : key;
};

const songView = (row: SongRow): Song => ({
  id: row.id,
  title: row.title,
  artist: row.artist,
  cover: row.cover,
  seconds: row.seconds,
  color: row.color,
  votes: row.votes,
  status: row.status,
  order: row.line_order,
  askedAt: row.asked_at,
  changedAt: row.changed_at,
  // Once it plays or is off the list, the DJ has no more use for the file.
  needsFile: row.needs_file === 1 && (row.status === 'new' || row.status === 'next'),
});

const cardView = (row: CardRow): Card => ({
  id: row.id,
  design: row.design,
  to: row.to_name,
  text: row.text,
  from: row.from_name,
  status: row.status,
  sentAt: row.sent_at,
  changedAt: row.changed_at,
});
const djCardView = (row: CardRow): Card => ({ ...cardView(row), writer: { guestId: row.guest_id, muted: row.muted === 1 } });

/** On the deck or waiting beside it. */
const isLinedUp = (status: SongStatus): boolean => status === 'next' || status === 'playing';

/** Picking a song is the DJ's approval, so from then on everyone may see it. */
const picked = (row: SongRow): boolean => isLinedUp(row.status) || row.status === 'played';
const isPublic = (row: SongRow): boolean => row.status !== 'skipped' && (row.public === 1 || picked(row));
const onScreen = (row: SongRow): boolean => row.status !== 'skipped' && row.status !== 'played' && (row.public === 1 || picked(row));

const once = <T>(make: () => T): (() => T) => {
  let made: { value: T } | null = null;
  return () => (made ??= { value: make() }).value;
};

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Addresses of this site itself. */
const RESERVED = new Set(['admin', 'dj', 'screen', 'api', 'assets', 'healthz']);

/** Kept as it was typed, for the poster. Big and small letters lead to the same party. */
const checkCode = (value: unknown): string => {
  const code = typeof value === 'string' ? value.trim() : '';
  const fits = code.length >= LIMITS.codeMin && code.length <= LIMITS.codeMax && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/i.test(code);
  if (!fits || RESERVED.has(code.toLowerCase())) throw new Refusal('bad-code');
  return code;
};

const checkEnd = (value: unknown): number | null => {
  if (value === undefined || value === null) return null;
  const now = Date.now();
  // A time in the past would end the party and delete its files. That has a button of its own, which asks first.
  if (typeof value !== 'number' || !(value > now) || value > now + LIMITS.partyDays * 24 * HOUR_MS) throw new Refusal('bad-request');
  return Math.round(value);
};

/** Null takes the countdown away. */
const checkCountdown = (value: unknown): { at: number | null; kind: Countdown['kind']; text: string } => {
  if (value === null) return { at: null, kind: 'party', text: '' };
  const { at, kind, text } = (typeof value === 'object' ? value : {}) as Partial<Record<keyof Countdown, unknown>>;
  const moment = checkEnd(at);
  if (moment === null) throw new Refusal('bad-request');
  return { at: moment, kind: COUNTDOWN_KINDS.find((one) => one === kind) ?? 'party', text: cleanText(text, LIMITS.sayText) };
};

/** When the break is over, or null when there is none. Taking the tick away ends it too. */
const backAt = (party: PartyRow): number | null => (party.breaks && party.back_at !== null && party.back_at > Date.now() ? party.back_at : null);

/** Tells by the first bytes. Drawings (SVG) can carry scripts, so only these three. */
const pictureType = (bytes: Uint8Array): string | null => {
  const start = Buffer.from(bytes.subarray(0, 12)).toString('latin1');
  if (start.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (start.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  return start.startsWith('RIFF') && start.endsWith('WEBP') ? 'image/webp' : null;
};

/** One without a name is an empty line of the form, and is left out. */
const checkSponsors = (value: unknown): Sponsor[] => {
  if (!Array.isArray(value) || value.length > LIMITS.sponsors) throw new Refusal('bad-request');
  return value
    .map((one: Partial<Record<keyof Sponsor, unknown>> | null) => ({
      name: cleanText(one?.name, LIMITS.sponsorName),
      line: cleanText(one?.line, LIMITS.sponsorLine),
      url: checkWebLink(one?.url),
      logo: typeof one?.logo === 'string' ? one.logo : '',
    }))
    .filter(({ name }) => name);
};

const checkWebLink = (value: unknown): string => {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return '';
  // What people write when they mean Instagram.
  if (/^@[\w.]{1,30}$/.test(text)) return `https://www.instagram.com/${text.slice(1)}/`;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && url.href.length <= LIMITS.sponsorUrl) return url.href;
  } catch {
    // Falls through to the refusal below.
  }
  throw new Refusal('bad-request');
};
