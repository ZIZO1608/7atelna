import type { AskBody, AskResult, Battle, Card, CardAction, CardWords, DjAction, DjSong, ErrorCode, LiveMessage, Me, Party, Preview, Recap, Saying, ScreenSong, Song, Track } from '../../../shared/types.ts';

/** A refusal from the server, or "offline" when it could not be reached. */
export class Failure extends Error {
  readonly code: ErrorCode | 'offline';
  readonly retryAt: number | undefined;
  constructor(code: ErrorCode | 'offline', retryAt?: number) {
    super(code);
    this.code = code;
    this.retryAt = retryAt;
  }
}

export type LineHandlers<S extends Song> = {
  message: (message: LiveMessage<S>) => void;
  /** True once connected, false while the line is down. */
  up: (up: boolean) => void;
};
export type Connect<S extends Song> = (on: LineHandlers<S>) => () => void;

export type SendFile = {
  file: File;
  title?: string;
  name?: string;
  note?: string;
  color?: number;
  /** Set when the DJ asked for the file of a song that is already on the list. */
  song?: number;
};

export type GuestApi = {
  connect: Connect<Song>;
  hello: () => Promise<{ party: Party; me: Me }>;
  search: (query: string, signal: AbortSignal) => Promise<{ tracks: Track[]; down: boolean }>;
  readLink: (link: string) => Promise<{ track: Track; recognised: boolean }>;
  ask: (body: AskBody) => Promise<AskResult>;
  /** The signal stops it half way. */
  sendFile: (what: SendFile, progress: (share: number) => void, signal: AbortSignal) => Promise<AskResult>;
  vote: (song: number, on: boolean) => Promise<unknown>;
  takeBack: (song: number) => Promise<{ nextAskAt: number }>;
  react: (counts: number[]) => Promise<unknown>;
  sendCard: (card: CardWords) => Promise<{ card: Card }>;
  takeBackCard: (card: number) => Promise<unknown>;
  battle: (battle: Battle['id'], side: 0 | 1) => Promise<unknown>;
  recap: () => Promise<Recap>;
  /** Where this phone's own page and push address live. */
  pushKey: () => Promise<{ key: string }>;
  rememberPhone: (phone: PushSubscriptionJSON & { lang: string }) => Promise<unknown>;
  forgetPhone: () => Promise<unknown>;
  manifest: string;
};

export type CountdownBody = { seconds: number; kind?: string; text?: string } | { at: number; kind: string; text: string } | Record<string, never>;

export type DjApi = {
  connect: Connect<DjSong>;
  act: (song: number, action: DjAction) => Promise<unknown>;
  /** Takes back the last press, if it was for this song. */
  undo: (song: number) => Promise<unknown>;
  card: (card: number, action: CardAction) => Promise<{ screens: number }>;
  clearScreen: () => Promise<unknown>;
  say: (say: Saying) => Promise<{ screens: number }>;
  /** An empty one takes the countdown away. */
  countdown: (to: CountdownBody) => Promise<unknown>;
  /** Zero minutes: back again. */
  takeBreak: (minutes: number) => Promise<unknown>;
  startBattle: (songs: [number, number]) => Promise<unknown>;
  stopBattle: () => Promise<unknown>;
  settings: (change: { open?: boolean; cooldownMin?: number; longer?: true }) => Promise<unknown>;
  mute: (guest: number, on: boolean) => Promise<unknown>;
  preview: (song: number) => Promise<Preview>;
  fileUrl: (file: string) => string;
  fetchFile: (file: string) => Promise<Blob>;
  fileSaved: (file: string) => Promise<unknown>;
};

export type ScreenApi = { connect: Connect<ScreenSong> };

const readError = (status: number, text: string): Failure => {
  try {
    const { error, retryAt } = JSON.parse(text) as { error: ErrorCode; retryAt?: number };
    return new Failure(error, retryAt);
  } catch {
    return new Failure(status === 413 ? 'too-big' : 'server');
  }
};

export const call = async <T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> => {
  const response = await fetch(path, {
    method,
    signal,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch((error: unknown) => {
    if (signal?.aborted) throw error;
    throw new Failure('offline');
  });
  const text = await response.text();
  if (!response.ok) throw readError(response.status, text);
  return JSON.parse(text) as T;
};

/** A page hidden for longer than this gets a fresh list when it is looked at again. */
const STALE_MS = 15_000;
/** The server beats every 20 seconds. Two missed beats and a bit means the line is dead. */
const SILENT_MS = 50_000;

/**
 * Keeps a page on the live line. Comes back by itself after a lock screen, a tunnel or a server restart.
 *
 * On plain http a browser has six connections for all its tabs together, and once they are used up every one of those
 * tabs freezes. Guests who scan the QR again get one more tab each time. So of the pages that `share` a line, one
 * nobody looks at gives it up as soon as another opens. Until then it keeps it: a phone in a pocket has to buzz.
 */
export const liveLine = <S extends Song>(path: string, { share = false } = {}): Connect<S> => (on) => {
  let source: EventSource | null = null;
  let retry = 0;
  /** True after this page gave its line up. It gets a new one when it is looked at. */
  let resting = false;
  let hiddenAt = 0;
  let heardAt = 0;
  const heard = () => {
    heardAt = Date.now();
  };

  const shut = () => {
    clearTimeout(retry);
    source?.close();
    source = null;
  };

  // Safari before 15.4 has no such channel. There, every tab keeps its line.
  const tabs = share && 'BroadcastChannel' in window ? new BroadcastChannel(path) : null;

  const open = () => {
    shut();
    resting = false;
    tabs?.postMessage('open');
    source = new EventSource(path);
    heard();
    source.addEventListener('beat', heard);
    source.onmessage = (event) => {
      heard();
      on.up(true);
      on.message(JSON.parse(event.data as string) as LiveMessage<S>);
    };
    source.onerror = () => {
      on.up(false);
      // The browser retries a dropped line itself, but gives up for good after an error page.
      if (source?.readyState === EventSource.CLOSED) retry = window.setTimeout(open, 3000 + Math.random() * 2000);
    };
  };

  // A phone that slept may hold a dead line without knowing it.
  const look = () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (resting || Date.now() - hiddenAt > STALE_MS) open();
  };
  const online = () => {
    if (!resting) open();
  };
  const giveUp = () => {
    if (!document.hidden) return;
    shut();
    resting = true;
  };
  tabs?.addEventListener('message', giveUp);
  // A page the browser puts to sleep hears nothing anyway.
  if (share) document.addEventListener('freeze', giveUp);

  // Bad Wi-Fi can drop a line without telling either end. A DJ must not stare at a frozen list.
  const listen = window.setInterval(() => {
    if (document.hidden || Date.now() - heardAt < SILENT_MS) return;
    on.up(false);
    open();
  }, 10_000);

  open();
  document.addEventListener('visibilitychange', look);
  window.addEventListener('online', online);
  return () => {
    clearInterval(listen);
    shut();
    tabs?.close();
    document.removeEventListener('freeze', giveUp);
    document.removeEventListener('visibilitychange', look);
    window.removeEventListener('online', online);
  };
};

const uploadId = (): string =>
  [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/**
 * An upload that has not moved for this long is over. It has to be long: progress counts what was handed to the phone's
 * network, and on weak internet the last part of a healthy upload takes most of a minute to really leave.
 */
const STALLED_MS = 120_000;

const sendWithProgress = (url: string, file: File, progress: (share: number) => void, signal: AbortSignal): Promise<AskResult> =>
  new Promise((done, fail) => {
    signal.throwIfAborted();
    const request = new XMLHttpRequest();
    const stop = () => request.abort();
    signal.addEventListener('abort', stop);
    let watch = 0;
    const moved = (share: number) => {
      clearTimeout(watch);
      watch = window.setTimeout(stop, STALLED_MS);
      progress(share);
    };
    request.open('PUT', url);
    request.setRequestHeader('content-type', 'application/octet-stream');
    request.upload.onprogress = (event) => event.lengthComputable && moved(event.loaded / event.total);
    request.upload.onload = () => moved(1);
    request.onloadend = () => {
      clearTimeout(watch);
      signal.removeEventListener('abort', stop);
    };
    request.onload = () =>
      request.status === 200
        ? done(JSON.parse(request.responseText) as AskResult)
        : fail(readError(request.status, request.responseText));
    request.onerror = request.onabort = () => fail(new Failure('offline'));
    moved(0);
    request.send(file);
  });

export const guestApi = (code: string): GuestApi => {
  const at = `/api/p/${encodeURIComponent(code)}`;
  // The same id on a second try lets the server see it is the same upload.
  const ids = new WeakMap<File, string>();
  return {
    connect: liveLine(`${at}/live`, { share: true }),
    hello: () => call('GET', at),
    search: (query, signal) => call('GET', `${at}/search?q=${encodeURIComponent(query)}`, undefined, signal),
    readLink: (link) => call('POST', `${at}/link`, { link }),
    ask: (body) => call('POST', `${at}/songs`, body),
    sendFile: async ({ file, ...about }, progress, signal) => {
      const id = ids.get(file) ?? uploadId();
      ids.set(file, id);
      const query = new URLSearchParams({ file: file.name, size: String(file.size) });
      for (const [key, value] of Object.entries(about)) if (value !== undefined && value !== '') query.set(key, String(value));
      const url = `${at}/files/${id}?${query}`;
      // A "no" is only heard before the file is on its way. And the last try may have arrived without us knowing.
      const { arrived } = await call<{ arrived: AskResult | null }>('GET', url, undefined, signal);
      return arrived ?? sendWithProgress(url, file, progress, signal);
    },
    vote: (song, on) => call('POST', `${at}/songs/${song}/vote`, { on }),
    takeBack: (song) => call('DELETE', `${at}/songs/${song}`),
    react: (counts) => call('POST', `${at}/react`, { counts }),
    sendCard: (card) => call('POST', `${at}/cards`, card),
    takeBackCard: (card) => call('DELETE', `${at}/cards/${card}`),
    battle: (battle, side) => call('POST', `${at}/battle/${battle}`, { side }),
    recap: () => call('GET', `${at}/recap`),
    pushKey: () => call('GET', '/api/push-key'),
    rememberPhone: (phone) => call('POST', `${at}/phone`, phone),
    forgetPhone: () => call('DELETE', `${at}/phone`),
    manifest: `${at}/app.webmanifest`,
  };
};

export const djApi = (code: string): DjApi => {
  const at = `/api/dj/${encodeURIComponent(code)}`;
  const fileUrl = (file: string) => `${at}/files/${file}`;
  return {
    connect: liveLine(`${at}/live`),
    act: (song, action) => call('POST', `${at}/songs/${song}`, { action }),
    undo: (song) => call('POST', `${at}/undo`, { song }),
    card: (card, action) => call('POST', `${at}/cards/${card}`, { action }),
    clearScreen: () => call('POST', `${at}/cards/clear`, {}),
    say: (say) => call('POST', `${at}/say`, say),
    countdown: (to) => call('POST', `${at}/countdown`, to),
    takeBreak: (minutes) => call('POST', `${at}/break`, { minutes }),
    startBattle: (songs) => call('POST', `${at}/battle`, { songs }),
    stopBattle: () => call('DELETE', `${at}/battle`),
    settings: (change) => call('POST', `${at}/settings`, change),
    mute: (guest, on) => call('POST', `${at}/guests/${guest}/mute`, { on }),
    preview: (song) => call('GET', `${at}/songs/${song}/preview`),
    fileUrl,
    fetchFile: async (file) => {
      const offline = () => {
        throw new Failure('offline');
      };
      const response = await fetch(fileUrl(file)).catch(offline);
      if (!response.ok) throw new Failure(response.status === 404 ? 'not-found' : 'server');
      return response.blob().catch(offline);
    },
    fileSaved: (file) => call('POST', `${fileUrl(file)}/saved`, {}),
  };
};

export const screenApi = (code: string): ScreenApi => ({ connect: liveLine(`/api/p/${encodeURIComponent(code)}/screen`) });
