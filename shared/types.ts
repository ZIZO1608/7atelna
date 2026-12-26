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
  /** What the DJ writes on the big screen has to be read from the back of the room. */
  sayText: 60,
  codeMin: 3,
  codeMax: 24,
  sponsors: 8,
  sponsorName: 40,
  sponsorLine: 80,
  sponsorUrl: 300,
  logoBytes: 1_000_000,
  breakMin: 120,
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

/** `logo` is the name of a picture under /logos, `url` a page or a profile. Both may be empty. */
export type Sponsor = { name: string; line: string; url: string; logo: string };

/** What the DJ can put on the big screen with one press. `own` carries words the DJ typed. */
export const SAYINGS = ['last-requests', 'cake', 'dance', 'photo', 'thanks', 'own'] as const;
export type Saying = { kind: (typeof SAYINGS)[number]; text: string };

/** The moment everybody counts down to. Without words of its own it ends in the usual ones for its kind. */
export const COUNTDOWN_KINDS = ['newyear', 'party'] as const;
export type Countdown = { at: number; kind: (typeof COUNTDOWN_KINDS)[number]; text: string };
/** The big screen counts this many seconds, and the phones join in for the last ten. */
export const COUNTDOWN_FROM = 60;

export const BATTLE_SECONDS = 60;
export type BattleSide = { song: number; title: string; artist: string; cover: string | null; color: number; votes: number };
/** Two songs, one minute, and every phone has one vote. Who won is a question of the clock and the numbers. */
export type Battle = {
  id: number;
  sides: [BattleSide, BattleSide];
  endsAt: number;
  /** Which side this phone is on. Missing when the news goes to everyone at once. */
  mine?: 0 | 1 | null;
};

/** What is left of a party the day after. */
export type Recap = {
  /** What played, in the order it played. */
  played: Song[];
  /** Most wanted first, played or not. */
  top: Song[];
  requests: number;
  guests: number;
  votes: number;
};

export type Party = {
  code: string;
  name: string;
  open: boolean;
  ended: boolean;
  endsAt: number;
  cooldownMin: number;
  maxUploadMb: number;
  sponsors: Sponsor[];
  countdown: Countdown | null;
  /** Chosen when the party was made. */
  battles: boolean;
  recap: boolean;
  /** Whether the DJ may take a break from new requests, and when the one going on now is over. */
  breaks: boolean;
  backAt: number | null;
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
  | { type: 'hello'; party: Party; songs: S[]; cards: Card[]; battle: Battle | null; me: Me | null; now: number }
  | { type: 'songs'; up: S[]; gone: number[] }
  | { type: 'party'; party: Party }
  | { type: 'cards'; up: Card[]; gone: number[] }
  /** For the big screen: open this card now. Null clears the screen. */
  | { type: 'card'; card: Card | null }
  /** For the big screen: show these words now. */
  | { type: 'say'; say: Saying }
  /** A battle began, a vote came in, or the DJ took it away. */
  | { type: 'battle'; battle: Battle | null }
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

/** What a phone is told while its page is closed. The words are chosen on the phone, in its own language. */
export type Push = {
  kind: 'next' | 'playing' | 'needs-file' | 'card' | 'recap';
  code: string;
  party: string;
  /** The song's title, where there is one. */
  song: string;
  /** A newer message about the same thing takes the place of the older one. */
  tag: string;
  lang: 'ar' | 'en';
};

export type ErrorCode =
  | 'bad-request'
  | 'not-found'
  | 'forbidden'
  | 'login'
  | 'closed'
  | 'break'
  | 'ended'
  | 'muted'
  | 'cooldown'
  | 'card-waiting'
  | 'battle-over'
  | 'code-taken'
  | 'bad-code'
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
  votes: number;
  filesMb: number;
};

export type AdminInfo = { parties: AdminParty[] };

/** Where phones should go. `local` means this page itself was opened on the server's own computer. */
export type Where = { base: string; local: boolean };
