import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { openDb, STEPS } from '../server/db.ts';

/** A party in the middle of the night: one song lined up, one still waiting. */
const NIGHT = `
INSERT INTO parties (id, code, name, dj_key, sponsor_name, sponsor_line, sponsor_url, created_at, ends_at)
  VALUES (1, 'abc', 'Old party', 'k', 'Cafe', 'Free tea', 'https://cafe.example/', 1, 2), (2, 'def', 'No sponsor', 'k', '', '', '', 1, 2);
INSERT INTO guests (id, party_id, token_hash, name, created_at) VALUES (1, 1, 'h', 'Maya', 1);
INSERT INTO songs (id, party_id, guest_id, song_key, kind, title, color, public, status, asked_at, changed_at)
  VALUES (1, 1, 1, 'a', 'text', 'Lined up', 0, 0, 'next', 1, 1), (2, 1, 1, 'b', 'text', 'Waiting', 0, 0, 'new', 1, 1);
INSERT INTO votes (song_id, guest_id, asked, note, created_at) VALUES (1, 1, 1, 'for Dana', 1), (2, 1, 1, 'for Karim', 1);
`;

test('a database from any older version gains what is missing and keeps its parties', () => {
  const dir = mkdtempSync(join(tmpdir(), '7atelna-db-'));
  for (let version = 1; version < STEPS.length; version++) {
    const path = join(dir, `version-${version}.db`);
    const old = new DatabaseSync(path);
    const [first = '', ...rest] = STEPS.slice(0, version);
    for (const step of [first, NIGHT, ...rest]) old.exec(step);
    old.exec(`PRAGMA user_version = ${version};`);
    old.close();

    const db = openDb(path);
    const all = (sql: string) => db.prepare(sql).all().map((row) => Object.values(row));
    assert.deepEqual(all('PRAGMA user_version'), [[STEPS.length]]);
    assert.deepEqual(all('SELECT name FROM parties'), [['Old party'], ['No sponsor']]);
    assert.deepEqual(all('SELECT count(*) FROM cards'), [[0]]);
    // The big screen goes on showing the words of a song that was already lined up.
    assert.deepEqual(all('SELECT shown_name, shown_note FROM votes ORDER BY song_id'), [['Maya', 'for Dana'], ['', '']]);
    assert.deepEqual(all('SELECT * FROM sponsors'), [[1, 0, 'Cafe', 'Free tea', 'https://cafe.example/', '']]);
    assert.deepEqual(all('SELECT battles, recap, countdown_at, breaks, back_at FROM parties WHERE id = 1'), [[0, 0, null, 1, null]]);
    db.close();
    openDb(path).close();
  }
  rmSync(dir, { recursive: true, force: true });
});
