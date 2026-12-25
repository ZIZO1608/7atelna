// What the browser and the server say to each other.

export const REACTIONS = ['🔥', '❤️', '💃', '👏'] as const;
export const TAPE_COLORS = 8;

export const LIMITS = {
  text: 120,
  name: 24,
  note: 60,
  partyName: 60,
  /** How far ahead a party can end. */
  partyDays: 366,
  cardText: 90,
} as const;

export type SongStatus = 'new' | 'next' | 'playing' | 'played' | 'skipped';
export type SongKind = 'catalog' | 'link' | 'text' | 'file';

/** A search result or a recognised link, before anyone has asked for it. */
export type Track = {
  source: 'deezer' | 'itunes' | 'link';
  id: string;
  title: string;
  artist: string;
  cover: string | null;
  seconds: number | null;
  /** The page the guest's link points at, and the site's name. */
  link: string | null;
  host: string | null;
};

/** A request as every phone in the party sees it. */
export type Song = {
  id: number;
  title: string;
  artist: string;
  cover: string | null;
  seconds: number | null;
  /** Tape colour. The same song has the same colour on every screen. */
  color: number;
  votes: number;
  status: SongStatus;
  /** Place in the "up next" line. Lower plays first. */
  order: number;
  askedAt: number;
  changedAt: number;
  /** The DJ does not have this song, asked for the file, and can still use it. */
  needsFile: boolean;
};

export type SongFile = {
  id: string;
  name: string;
  bytes: number;
  kbps: number | null;
  lossless: boolean;
  /** When the DJ's laptop finished saving it. */
  savedAt: number | null;
};

/** Someone behind a request, for the DJ to mute. */
export type Asker = { guestId: number; name: string; muted: boolean };

/** The name and the dedication that go with a song, and how many others want it too. */
export type Words = { by: string; more: number; note: string };

/** What only the DJ sees. */
export type DjSong = Song & Words & {
  kind: SongKind;
  /** What "copy" puts on the clipboard, ready for any DJ program's search box. */
  search: string;
  bpm: number | null;
  link: string | null;
  host: string | null;
  askers: Asker[];
  playedBefore: number | null;
  file: SongFile | null;
};

/** The big screen. Names and dedications are filled in only once the DJ picks the song. */
export type ScreenSong = Song & Words;

/** The occasions a greeting card can be for. Each has its own picture, colour and sparks. */
export const CARD_DESIGNS = ['birthday', 'wedding', 'love', 'newyear', 'eid'] as const;
export type CardDesign = (typeof CARD_DESIGNS)[number];
export type CardStatus = 'new' | 'shown' | 'skipped';

/** What is written on a card. */
export type CardWords = { design: CardDesign; to: string; text: string; from: string };

/** A greeting card. Only its writer and the DJ see it, until the DJ puts it on the big screen. */
export type Card = CardWords & {
  id: number;
  status: CardStatus;
  sentAt: number;
  changedAt: number;
  /** Who wrote it. Only the DJ gets this. */
  writer?: { guestId: number; muted: boolean };
};

export type CardAction = 'show' | 'skip';

export type Sponsor = { name: string; line: string; url: string };

export type Party = {
  code: string;
  name: string;
  open: boolean;
  ended: boolean;
  endsAt: number;
  cooldownMin: number;
  maxUploadMb: number;
  sponsor: Sponsor | null;
  online: number;
};

export type Me = {
  name: string;
  /** When this guest may ask for a new song again. 0 means now. */
  nextAskAt: number;
  muted: boolean;
  mine: Record<number, 'asked' | 'voted'>;
};

export type LiveMessage<S extends Song> =
  | { type: 'hello'; party: Party; songs: S[]; cards: Card[]; me: Me | null; now: number }
  | { type: 'songs'; up: S[]; gone: number[] }
  | { type: 'party'; party: Party }
  | { type: 'cards'; up: Card[]; gone: number[] }
  /** For the big screen: open this card now. Null clears the screen. */
  | { type: 'card'; card: Card | null }
  | { type: 'react'; counts: number[] };

export type AskBody = {
  /** One of these three says which song. */
  pick?: { source: 'deezer' | 'itunes'; id: string };
  link?: string;
  text?: string;
  name?: string;
  note?: string;
  color?: number;
};

export type AskResult = {
  song: Song;
  /** Someone had already asked for it, so this counted as a vote. */
  merged: boolean;
  nextAskAt: number;
};

export type DjAction = 'next' | 'first' | 'play' | 'done' | 'skip' | 'back' | 'ask-file';

export type Preview =
  | { kind: 'audio'; url: string }
  | { kind: 'youtube'; id: string }
  | { kind: 'link'; url: string };

export type ErrorCode =
  | 'bad-request'
  | 'not-found'
  | 'forbidden'
  | 'login'
  | 'closed'
  | 'ended'
  | 'muted'
  | 'cooldown'
  | 'card-waiting'
  | 'too-fast'
  | 'too-big'
  | 'not-audio'
  | 'video'
  | 'storage-full'
  | 'server';

export type ApiError = { error: ErrorCode; retryAt?: number };

/** Admin side. */
export type AdminParty = Party & {
  id: number;
  djKey: string;
  createdAt: number;
  songs: number;
  guests: number;
  filesMb: number;
};

export type AdminInfo = { parties: AdminParty[] };

/** Where phones should go. `local` means this page itself was opened on the server's own computer. */
export type Where = { base: string; local: boolean };
