import { DatabaseSync } from 'node:sqlite';

/**
 * The database, step by step. A new one takes every step, an older one only those it has not had yet.
 * So a step that is out in the world never changes: what comes later is a new step at the end.
 */
export const STEPS = [
  `
CREATE TABLE parties (
  id            INTEGER PRIMARY KEY,
  code          TEXT    NOT NULL UNIQUE COLLATE NOCASE CHECK (length(code) BETWEEN 3 AND 24),
  name          TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  dj_key        TEXT    NOT NULL,
  open          INTEGER NOT NULL DEFAULT 1 CHECK (open IN (0, 1)),
  cooldown_min  INTEGER NOT NULL DEFAULT 10 CHECK (cooldown_min BETWEEN 0 AND 120),
  sponsor_name  TEXT    NOT NULL DEFAULT '',
  sponsor_line  TEXT    NOT NULL DEFAULT '',
  sponsor_url   TEXT    NOT NULL DEFAULT '',
  created_at    INTEGER NOT NULL,
  ends_at       INTEGER NOT NULL
) STRICT;

CREATE TABLE guests (
  id          INTEGER PRIMARY KEY,
  party_id    INTEGER NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  token_hash  TEXT    NOT NULL,
  name        TEXT    NOT NULL DEFAULT '',
  muted       INTEGER NOT NULL DEFAULT 0 CHECK (muted IN (0, 1)),
  last_ask_at INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  UNIQUE (party_id, token_hash)
) STRICT;

CREATE TABLE songs (
  id          INTEGER PRIMARY KEY,
  party_id    INTEGER NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  guest_id    INTEGER REFERENCES guests(id) ON DELETE SET NULL,
  song_key    TEXT    NOT NULL,
  kind        TEXT    NOT NULL CHECK (kind IN ('catalog', 'link', 'text', 'file')),
  title       TEXT    NOT NULL CHECK (length(title) > 0),
  artist      TEXT    NOT NULL DEFAULT '',
  cover       TEXT,
  seconds     INTEGER,
  bpm         INTEGER,
  source      TEXT,
  source_id   TEXT,
  link        TEXT,
  host        TEXT,
  color       INTEGER NOT NULL CHECK (color BETWEEN 0 AND 7),
  -- Words a guest typed, and names of uploaded files, stay between that guest and the DJ until the DJ picks the song.
  public      INTEGER NOT NULL CHECK (public IN (0, 1)),
  status      TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'next', 'playing', 'played', 'skipped')),
  line_order  REAL    NOT NULL DEFAULT 0,
  needs_file  INTEGER NOT NULL DEFAULT 0 CHECK (needs_file IN (0, 1)),
  asked_at    INTEGER NOT NULL,
  changed_at  INTEGER NOT NULL
) STRICT;
CREATE INDEX songs_by_party ON songs (party_id, status);
CREATE INDEX songs_by_guest ON songs (guest_id);
-- The same song can only be waiting once per party, and only one song plays at a time.
CREATE UNIQUE INDEX songs_waiting_once ON songs (party_id, song_key) WHERE status IN ('new', 'next', 'playing');
CREATE UNIQUE INDEX songs_one_playing ON songs (party_id) WHERE status = 'playing';

CREATE TABLE votes (
  song_id    INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  guest_id   INTEGER NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  asked      INTEGER NOT NULL DEFAULT 0 CHECK (asked IN (0, 1)),
  note       TEXT    NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (song_id, guest_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX votes_by_guest ON votes (guest_id);

CREATE TABLE files (
  id         TEXT    PRIMARY KEY,
  party_id   INTEGER NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  song_id    INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  guest_id   INTEGER REFERENCES guests(id) ON DELETE SET NULL,
  stored     TEXT    NOT NULL UNIQUE,
  ext        TEXT    NOT NULL,
  mime       TEXT    NOT NULL,
  bytes      INTEGER NOT NULL CHECK (bytes > 0),
  kbps       INTEGER,
  lossless   INTEGER NOT NULL DEFAULT 0 CHECK (lossless IN (0, 1)),
  created_at INTEGER NOT NULL,
  saved_at   INTEGER
) STRICT;
CREATE INDEX files_by_song ON files (song_id);
CREATE INDEX files_by_party ON files (party_id);
`,
  `
-- Greeting cards for the big screen.
CREATE TABLE cards (
  id         INTEGER PRIMARY KEY,
  party_id   INTEGER NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  guest_id   INTEGER NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  design     TEXT    NOT NULL,
  to_name    TEXT    NOT NULL DEFAULT '',
  text       TEXT    NOT NULL CHECK (length(text) > 0),
  from_name  TEXT    NOT NULL DEFAULT '',
  status     TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'shown', 'skipped')),
  sent_at    INTEGER NOT NULL,
  changed_at INTEGER NOT NULL
) STRICT;
CREATE INDEX cards_by_party ON cards (party_id);
CREATE INDEX cards_by_guest ON cards (guest_id);
-- One card per guest waits for the DJ at a time.
CREATE UNIQUE INDEX cards_waiting_once ON cards (guest_id) WHERE status = 'new';
`,
  `
-- The words the DJ saw when picking the song. The big screen shows these, whatever a guest writes afterwards.
ALTER TABLE votes ADD COLUMN shown_name TEXT NOT NULL DEFAULT '';
ALTER TABLE votes ADD COLUMN shown_note TEXT NOT NULL DEFAULT '';
UPDATE votes SET shown_note = note, shown_name = (SELECT name FROM guests WHERE guests.id = votes.guest_id)
  WHERE song_id IN (SELECT id FROM songs WHERE status IN ('next', 'playing'));
`,
];

export type Db = DatabaseSync;

export const openDb = (path: string): Db => {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  STEPS.slice(version).forEach((step, i) =>
    transaction(db, () => {
      db.exec(step);
      db.exec(`PRAGMA user_version = ${version + i + 1}`);
    }),
  );
  return db;
};

/** Runs the work as one all-or-nothing step. */
export const transaction = <T>(db: Db, work: () => T): T => {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
};
