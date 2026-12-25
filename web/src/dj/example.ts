import type { DjAction, DjSong, SongStatus } from '../../../shared/types.ts';
import type { Say } from '../lib/lang.ts';

/** A practice request, shown while the list is still empty, so a DJ who was never briefed can try every button. */
export const EXAMPLE_ID = -1;

export const exampleSong = (t: Say): DjSong => ({
  id: EXAMPLE_ID,
  title: 'Tamally Maak',
  artist: 'Amr Diab',
  cover: null,
  seconds: 271,
  color: 0,
  votes: 5,
  status: 'new',
  order: 0,
  askedAt: 0,
  changedAt: 0,
  needsFile: false,
  kind: 'catalog',
  search: 'Amr Diab Tamally Maak',
  bpm: null,
  link: null,
  host: null,
  by: t('exampleName'),
  more: 4,
  note: t('exampleNote'),
  askers: [],
  playedBefore: null,
  file: null,
});

const AFTER: Partial<Record<DjAction, SongStatus>> = { next: 'next', first: 'next', play: 'playing', done: 'new', skip: 'new', back: 'new' };

export const practise = (song: DjSong, action: DjAction): DjSong =>
  action === 'ask-file' ? { ...song, needsFile: !song.needsFile } : { ...song, status: AFTER[action] ?? song.status };
