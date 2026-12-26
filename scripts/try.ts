// npm run try: a sample party with requests already in it, on this computer only.
// Good for a first look, or for showing a DJ. Nothing is kept after you close it.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Track } from '../shared/types.ts';
import { stayAwake } from '../server/awake.ts';
import { config } from '../server/config.ts';
import { explainStart, start } from '../server/start.ts';

// Not the one from .env: that belongs to the real parties, and this one is printed for everybody to see.
const PASSWORD = 'try';
const dir = mkdtempSync(join(tmpdir(), '7atelna-try-'));
const { parties, port, stop } = await start({ ...config, dataDir: dir, uploadDir: join(dir, 'uploads') }, PASSWORD).catch((error: unknown) => explainStart(error, config));

const party = parties.create({ name: 'سهرة رأس السنة', code: 'try' });
parties.update(party.id, {
  cooldownMin: 0,
  battles: true,
  recap: true,
  sponsors: [
    { name: 'كافيه الياسمين', line: 'قهوتك بعد السهرة علينا' },
    { name: 'Studio Nour', line: 'Party photos the next morning' },
  ],
});

type Sample = { title: string; artist: string; seconds?: number; by: string; note?: string; votes: number; typed?: boolean; link?: string; host?: string };
const SAMPLES: Sample[] = [
  { title: 'Tamally Maak', artist: 'Amr Diab', seconds: 271, by: 'مايا', note: 'لأحلى شلة', votes: 12 },
  { title: 'Blinding Lights', artist: 'The Weeknd', seconds: 200, by: 'Karim', votes: 9 },
  { title: 'نسم علينا الهوا', artist: 'فيروز', seconds: 214, by: 'دانا', note: 'لأمي', votes: 7 },
  { title: 'يا مال الشام', artist: 'صباح فخري', seconds: 402, by: 'سامر', votes: 6 },
  { title: 'As It Was', artist: 'Harry Styles', seconds: 167, by: 'Yara', votes: 4, link: 'https://www.youtube.com/watch?v=H5v3kku4y6Q', host: 'YouTube' },
  { title: 'شي دبكة قوية', artist: '', by: 'رامي', votes: 2, typed: true },
  { title: 'Never Gonna Give You Up', artist: 'Rick Astley', seconds: 213, by: '', votes: 1 },
];

SAMPLES.forEach((sample, i) => {
  const track: Track = {
    source: 'link',
    id: '',
    title: sample.title,
    artist: sample.artist,
    cover: null,
    seconds: sample.seconds ?? null,
    link: sample.link ?? null,
    host: sample.host ?? null,
  };
  const asker = parties.guest(party, `sample-${i}`);
  const { song } = parties.ask(parties.byId(party.id), asker, {
    track,
    kind: sample.typed ? 'text' : sample.link ? 'link' : 'catalog',
    typed: Boolean(sample.typed),
    name: sample.by,
    note: sample.note ?? '',
    color: undefined,
  });
  for (let v = 1; v < sample.votes; v++) {
    const voter = parties.guest(party, `voter-${v}`);
    if (sample.typed) parties.ask(parties.byId(party.id), voter, { track, kind: 'text', typed: true, name: '', note: '', color: undefined });
    else parties.vote(party, voter, song.id, true);
  }
});

// Two greeting cards, waiting for the DJ to put them on the big screen.
parties.sendCard(party, parties.guest(party, 'sample-0'), { design: 'birthday', to: 'لين', text: 'كل سنة وضحكتك مالية الدنيا. الليلة ليلتك!', from: 'مايا' });
parties.sendCard(party, parties.guest(party, 'sample-1'), { design: 'newyear', to: 'the whole crew', text: 'Another year, same people, louder music. Love you all.', from: 'Karim' });

const base = `http://localhost:${port}`;
console.log(`
  Sample party is running. Close it with Ctrl+C.

  Guest       ${base}/try
  DJ          ${base}/dj/try#k=${party.dj_key}
  Big screen  ${base}/screen/try
  Admin       ${base}/admin   (password: ${PASSWORD})
`);
stayAwake();

const leave = () => void stop().then(() => (rmSync(dir, { recursive: true, force: true }), process.exit(0)));
process.on('SIGINT', leave);
process.on('SIGTERM', leave);
