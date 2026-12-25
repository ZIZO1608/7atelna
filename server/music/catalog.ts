import type { Track } from '../../shared/types.ts';
import { Pace } from '../limits.ts';
import { log } from '../log.ts';
import { fold, songKey } from '../../shared/text.ts';
import { fetchJson } from './http.ts';

type DeezerTrack = {
  id: number;
  title: string;
  isrc?: string;
  duration: number;
  bpm?: number;
  preview?: string;
  artist: { name: string };
  album?: { md5_image?: string; cover_big?: string };
};
type DeezerAnswer<T> = T & { error?: { message: string; code: number } };

type ItunesTrack = {
  trackId: number;
  trackName: string;
  artistName: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
};

export type CatalogSettings = { deezerUrl: string; itunesUrl: string; musicCountry: string };

const CACHE_MS = 30 * 60_000;
/** For an answer given while one of the sources was down. "No match" may only mean "ask again". */
const HALF_ANSWER_MS = 15_000;
const CACHE_MAX = 800;
const RESULTS = 7;

/** Song search. Deezer answers first; the iTunes store fills in when Deezer is thin or down. Neither needs a key. */
export class Catalog {
  readonly #settings: CatalogSettings;
  readonly #searches = new Map<string, { until: number; tracks: Promise<Track[]> }>();
  readonly #tracks = new Map<string, Track>();
  /** Deezer allows 50 calls in 5 seconds from one address, and a full dance floor types faster than that. */
  readonly #deezerPace = new Pace(18, 160);
  /** The iTunes store allows about 20 a minute. */
  readonly #itunesPace = new Pace(8, 5000);

  constructor(settings: CatalogSettings) {
    this.#settings = settings;
  }

  /** Throws only when every source is down, so the page can say "type it and send it as it is". */
  search(query: string): Promise<Track[]> {
    const key = fold(query);
    if (key.length < 2) return Promise.resolve([]);
    const cached = this.#searches.get(key);
    if (cached && Date.now() < cached.until) return cached.tracks;
    const answer = this.#ask(query);
    const search = { until: Date.now() + CACHE_MS, tracks: answer.then(({ tracks }) => tracks) };
    remember(this.#searches, key, search);
    answer.then(
      ({ whole }) => {
        if (!whole) search.until = Date.now() + HALF_ANSWER_MS;
      },
      // A failure must not stay in the cache.
      () => this.#searches.delete(key),
    );
    return search.tracks;
  }

  async #ask(query: string): Promise<{ tracks: Track[]; whole: boolean }> {
    let failed = 0;
    const attempt = async (source: string, work: Promise<Track[]>): Promise<Track[]> => {
      try {
        return await work;
      } catch (error) {
        failed++;
        log.warn('search-source-down', { source, message: String(error) });
        return [];
      }
    };
    const first = await attempt('deezer', this.#deezerSearch(query));
    const second = first.length >= 3 ? [] : await attempt('itunes', this.#itunesSearch(query));
    if (failed === 2) throw new Error('every song source is down');
    const seen = new Set<string>();
    const unique = [...first, ...second].filter((track) => {
      const key = songKey(track.title, track.artist);
      return seen.has(key) ? false : Boolean(seen.add(key));
    });
    for (const track of unique) remember(this.#tracks, `${track.source}:${track.id}`, track);
    return { tracks: unique.slice(0, RESULTS), whole: failed === 0 };
  }

  /** The full record for a result someone picked. The page sends only the id, never the words or the cover. */
  async byId(source: 'deezer' | 'itunes', id: string): Promise<Track | null> {
    if (!/^\d{1,15}$/.test(id)) return null;
    const known = this.#tracks.get(`${source}:${id}`);
    if (known) return known;
    const track = source === 'deezer' ? await this.#deezerTrack(id) : await this.#itunesTrack(id);
    if (track) remember(this.#tracks, `${source}:${id}`, track);
    return track;
  }

  /** Deezer knows the tempo of many songs. 0 means it does not. */
  async bpm(id: string): Promise<number | null> {
    const track = await this.#deezerRaw(id);
    return track?.bpm ? Math.round(track.bpm) : null;
  }

  /** A 30-second sample. The links expire, so this is asked for fresh each time. */
  async sample(source: string, id: string): Promise<string | null> {
    if (source === 'deezer') return (await this.#deezerRaw(id))?.preview || null;
    const [track] = await this.#itunes(`/lookup?id=${id}&country=${this.#settings.musicCountry}`);
    return track?.previewUrl ?? null;
  }

  async #deezerSearch(query: string): Promise<Track[]> {
    const url = `${this.#settings.deezerUrl}/search?q=${encodeURIComponent(query)}&limit=15`;
    await this.#deezerPace.turn(2000);
    const answer = await fetchJson<DeezerAnswer<{ data?: DeezerTrack[] }>>(url, { timeoutMs: 3000 });
    if (answer.error) throw new Error(`deezer: ${answer.error.message}`);
    const recordings = new Set<string>();
    return (answer.data ?? [])
      .filter((t) => !t.isrc || (!recordings.has(t.isrc) && recordings.add(t.isrc)))
      .map(fromDeezer);
  }

  async #deezerRaw(id: string): Promise<DeezerTrack | null> {
    await this.#deezerPace.turn(5000);
    const track = await fetchJson<DeezerAnswer<DeezerTrack>>(`${this.#settings.deezerUrl}/track/${id}`);
    return track.error ? null : track;
  }

  async #deezerTrack(id: string): Promise<Track | null> {
    const track = await this.#deezerRaw(id);
    return track && fromDeezer(track);
  }

  async #itunes(path: string): Promise<ItunesTrack[]> {
    await this.#itunesPace.turn(0);
    const answer = await fetchJson<{ results?: ItunesTrack[] }>(`${this.#settings.itunesUrl}${path}`, { timeoutMs: 3500 });
    return (answer.results ?? []).filter((t) => t.trackId && t.trackName);
  }

  async #itunesSearch(query: string): Promise<Track[]> {
    const term = encodeURIComponent(query);
    const found = await this.#itunes(`/search?term=${term}&entity=song&limit=10&country=${this.#settings.musicCountry}`);
    return found.map(fromItunes);
  }

  async #itunesTrack(id: string): Promise<Track | null> {
    const [track] = await this.#itunes(`/lookup?id=${id}&country=${this.#settings.musicCountry}`);
    return track ? fromItunes(track) : null;
  }
}

const fromDeezer = (track: DeezerTrack): Track => ({
  source: 'deezer',
  id: String(track.id),
  title: track.title.trim(),
  artist: track.artist.name.trim(),
  cover: track.album?.md5_image ? (track.album.cover_big ?? null) : null,
  seconds: track.duration || null,
  link: null,
  host: null,
});

const fromItunes = (track: ItunesTrack): Track => ({
  source: 'itunes',
  id: String(track.trackId),
  title: track.trackName.trim(),
  artist: track.artistName.trim(),
  cover: track.artworkUrl100?.replace(/\/\d+x\d+bb\./, '/500x500bb.') ?? null,
  seconds: track.trackTimeMillis ? Math.round(track.trackTimeMillis / 1000) : null,
  link: null,
  host: null,
});

/** A Map that drops its oldest entry once it is full. */
const remember = <V>(map: Map<string, V>, key: string, value: V): void => {
  map.delete(key);
  map.set(key, value);
  if (map.size > CACHE_MAX) map.delete(map.keys().next().value as string);
};
