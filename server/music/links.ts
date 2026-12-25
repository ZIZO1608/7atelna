import type { Track } from '../../shared/types.ts';
import { log } from '../log.ts';
import { cleanText, fold, splitTitle } from '../../shared/text.ts';
import type { Catalog } from './catalog.ts';
import { fetchJson, fetchText } from './http.ts';

type Words = { title: string; artist: string; cover?: string | null };

type Site = {
  name: string;
  /** Hosts this site uses, short share links included. The server never opens any other address. */
  hosts: string[];
  /** Turns the link into title and artist, or null if the link is not a song. */
  read: (url: URL, catalog: Catalog) => Promise<Words | Track | null>;
};

const onHosts = (hosts: string[], host: string): boolean => hosts.some((h) => host === h || host.endsWith(`.${h}`));

const youtubeId = (url: URL): string | null => {
  const id = url.hostname === 'youtu.be'
    ? url.pathname.slice(1).split('/')[0]
    : (url.searchParams.get('v') ?? url.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)/)?.[1]);
  return id && /^[\w-]{11}$/.test(id) ? id : null;
};

const SITES: Site[] = [
  {
    name: 'YouTube',
    hosts: ['youtube.com', 'youtu.be'],
    read: async (url) => {
      const id = youtubeId(url);
      if (!id) return null;
      const page = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
      const video = await fetchJson<{ title: string; author_name: string }>(
        `https://www.youtube.com/oembed?format=json&url=${page}`,
      );
      return { ...splitTitle(video.title, video.author_name), cover: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
    },
  },
  {
    name: 'Spotify',
    hosts: ['open.spotify.com', 'spotify.link', 'spotify.app.link'],
    read: async (url) => {
      const page = trackPath(url, /\/track\/(\w{22})/) ? url : new URL(await finalUrl(url, 'Spotify'));
      const id = trackPath(page, /\/track\/(\w{22})/);
      if (!id) return null;
      const { body } = await fetchText(`https://open.spotify.com/embed/track/${id}`);
      const artist = jsonText(body.match(/"artists":\[\{"name":"((?:[^"\\]|\\.)*)"/)?.[1]);
      const about = await fetchJson<{ title: string; thumbnail_url?: string }>(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${id}`)}`,
      );
      return { title: about.title, artist, cover: about.thumbnail_url ?? null };
    },
  },
  {
    name: 'Anghami',
    hosts: ['play.anghami.com', 'www.anghami.com', 'open.anghami.com', 'anghami.com', 'angham.me'],
    read: async (url) => {
      const page = trackPath(url, /\/song\/(\d+)/) ? url : new URL(await finalUrl(url, 'Anghami'));
      const id = trackPath(page, /\/song\/(\d+)/);
      if (!id) return null;
      const { body } = await fetchText(`https://play.anghami.com/song/${id}`);
      // "‏عمرو دياب · أغنية · 2026"
      const artist = meta(body, 'og:description').split('·')[0]?.trim() ?? '';
      return { title: meta(body, 'og:title'), artist };
    },
  },
  {
    name: 'SoundCloud',
    hosts: ['soundcloud.com', 'on.soundcloud.com', 'm.soundcloud.com'],
    read: async (url) => {
      const page = url.hostname === 'on.soundcloud.com' ? await finalUrl(url, 'SoundCloud') : `https://soundcloud.com${url.pathname}`;
      const track = await fetchJson<{ title: string; author_name: string; thumbnail_url?: string }>(
        `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(page)}`,
      );
      const title = track.title.replace(new RegExp(`\\s+by\\s+${escapeRegExp(track.author_name)}$`), '');
      return { ...splitTitle(title, track.author_name), cover: track.thumbnail_url ?? null };
    },
  },
  {
    name: 'Deezer',
    hosts: ['www.deezer.com', 'deezer.com', 'link.deezer.com', 'deezer.page.link'],
    read: async (url, catalog) => {
      const page = trackPath(url, /\/track\/(\d+)/) ? url : new URL(await finalUrl(url, 'Deezer'));
      const id = trackPath(page, /\/track\/(\d+)/);
      return id ? catalog.byId('deezer', id) : null;
    },
  },
  {
    name: 'Apple Music',
    hosts: ['music.apple.com', 'itunes.apple.com'],
    read: async (url, catalog) => {
      const id = url.searchParams.get('i') ?? trackPath(url, /\/song\/(?:[^/]+\/)?(\d+)/);
      return id ? catalog.byId('itunes', id) : null;
    },
  },
];

const trackPath = (url: URL, pattern: RegExp): string | null => url.pathname.match(pattern)?.[1] ?? null;

/** Follows a short share link, but only from one of the site's own hosts to another. */
const finalUrl = async (url: URL, siteName: string): Promise<string> => {
  const site = SITES.find((s) => s.name === siteName);
  const fetched = await fetchText(url.href, { allowHost: (host) => onHosts(site?.hosts ?? [], host) });
  // Some share pages point at the song from their HTML instead of redirecting.
  return meta(fetched.body, 'og:url') || fetched.url;
};

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const jsonText = (escaped: string | undefined): string => {
  if (!escaped) return '';
  try {
    return JSON.parse(`"${escaped}"`) as string;
  } catch {
    return '';
  }
};

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' };

const meta = (html: string, property: string): string => {
  const tag = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${escapeRegExp(property)}["'][^>]*>`, 'i'))?.[0];
  const content = tag?.match(/content=(?:"([^"]*)"|'([^']*)')/i);
  return (content?.[1] ?? content?.[2] ?? '')
    .replace(/&(#?\w+);/g, (whole, name: string) => {
      if (ENTITIES[name]) return ENTITIES[name];
      const code = name.startsWith('#x') ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      return name.startsWith('#') && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
    })
    .trim();
};

/** People paste "Listen to this https://youtu.be/… 🔥". This finds the link in it. */
export const findLink = (text: string): URL | null => {
  const match = text.match(/https?:\/\/[^\s<>"']+/i)?.[0]
    ?? text.match(/(?:^|\s)((?:www\.|m\.|music\.|open\.|play\.|on\.)?(?:youtube\.com|youtu\.be|spotify\.com|spotify\.link|anghami\.com|soundcloud\.com|deezer\.com|apple\.com)\/[^\s<>"']+)/i)?.[1];
  if (!match) return null;
  try {
    const url = new URL(/^https?:/i.test(match) ? match : `https://${match}`);
    url.protocol = 'https:';
    url.username = '';
    url.password = '';
    url.port = '';
    return url.hostname.includes('.') ? url : null;
  } catch {
    return null;
  }
};

/** Reads a link. A link nobody can read still goes to the DJ, named after its site. */
export const readLink = async (url: URL, catalog: Catalog): Promise<{ track: Track; recognised: boolean }> => {
  const site = SITES.find((s) => onHosts(s.hosts, url.hostname));
  const host = site?.name ?? url.hostname.replace(/^www\./, '');
  const link = url.href.slice(0, 500);
  const plain: Track = { source: 'link', id: link, title: host, artist: '', cover: null, seconds: null, link, host };
  if (!site) return { track: plain, recognised: false };
  try {
    const words = await site.read(url, catalog);
    if (!words?.title) return { track: plain, recognised: false };
    if ('source' in words) return { track: { ...words, link, host }, recognised: true };
    const title = cleanText(words.title, 160);
    const artist = cleanText(words.artist, 120);
    const match = await sameSong(title, artist, catalog);
    const track = match ?? { ...plain, title, artist, cover: words.cover ?? null };
    return { track: { ...track, link, host }, recognised: true };
  } catch (error) {
    log.warn('link-unreadable', { host, message: String(error) });
    return { track: plain, recognised: false };
  }
};

/** Looks the song up in the catalog, and accepts the answer only if the words really agree. */
const sameSong = async (title: string, artist: string, catalog: Catalog): Promise<Track | null> => {
  if (!artist) return null;
  const found = await catalog.search(`${artist} ${title}`).catch(() => []);
  const wanted = new Set(fold(`${title} ${artist}`).split(' '));
  return found.find((track) => {
    const share = (text: string): number => {
      const words = fold(text).split(' ').filter(Boolean);
      return words.length ? words.filter((w) => wanted.has(w)).length / words.length : 0;
    };
    const titleWords = fold(title).split(' ').filter(Boolean);
    const back = new Set(fold(`${track.title} ${track.artist}`).split(' '));
    const covered = titleWords.filter((w) => back.has(w)).length / Math.max(1, titleWords.length);
    return share(track.title) >= 0.99 && share(track.artist) >= 0.5 && covered >= 0.6;
  }) ?? null;
};

/** The video id, when the link is a YouTube one. */
export const youtubeIdOf = (link: string | null): string | null => {
  if (!link) return null;
  try {
    const url = new URL(link);
    return onHosts(['youtube.com', 'youtu.be'], url.hostname) ? youtubeId(url) : null;
  } catch {
    return null;
  }
};
