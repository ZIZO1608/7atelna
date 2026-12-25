import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const deezer = (id: number, title: string, artist: string, isrc: string, duration = 200) => ({
  id,
  readable: true,
  title,
  isrc,
  duration,
  link: `https://www.deezer.com/track/${id}`,
  preview: `https://cdnt-preview.dzcdn.net/api/1/1/${id}.mp3?hdnea=exp=1`,
  artist: { id: 1, name: artist },
  album: { id: 2, title, md5_image: `md5${id}`, cover_big: `https://cdn-images.dzcdn.net/images/cover/md5${id}/500x500-000000-80-0-0.jpg` },
});

const SONGS = [
  deezer(81102882, 'Tamally Maak', 'Amr Diab', 'EGA020501614', 271),
  // The same recording on a best-of album. Search must show it once.
  deezer(81103740, 'Tamally Maak', 'Amr Diab', 'EGA020501614', 271),
  deezer(4224083122, 'تملي معاك (ميكس)', 'Elkomnda Mero', 'GXGC72600143', 200),
  deezer(3786363472, 'Never Gonna Give You Up', 'Rick Astley', 'GBARL9300135', 213),
];

/** Stands in for Deezer and iTunes, with answers copied from the real ones. */
export const startMusicServer = async (): Promise<{ url: string; server: Server; calls: string[]; breakIt: (what: boolean | 'deezer') => void }> => {
  const calls: string[] = [];
  let broken: boolean | 'deezer' = false;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    calls.push(url.pathname + url.search);
    if (broken === true || (broken === 'deezer' && !url.searchParams.has('term'))) {
      res.statusCode = 503;
      return res.end();
    }
    res.setHeader('content-type', 'application/json');
    const track = url.pathname.match(/^\/track\/(\d+)$/)?.[1];
    if (track) {
      const song = SONGS.find((s) => String(s.id) === track);
      return res.end(JSON.stringify(song ? { ...song, bpm: 128.4 } : { error: { type: 'DataException', message: 'no data', code: 800 } }));
    }
    if (url.pathname === '/search' && url.searchParams.has('q')) {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const words = q.split(/\s+/);
      const data = SONGS.filter((s) => (/تملي/.test(q) ? /tamally|تملي/i : new RegExp(words[words.length - 1] ?? '', 'i')).test(`${s.title} ${s.artist.name}`));
      return res.end(JSON.stringify({ data, total: data.length }));
    }
    if (url.pathname === '/search') {
      return res.end(
        JSON.stringify({
          resultCount: 1,
          results: [{ trackId: 77, trackName: 'Yalla', artistName: 'Someone', artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg', trackTimeMillis: 181000, previewUrl: 'https://audio-ssl.itunes.apple.com/p.m4a' }],
        }),
      );
    }
    return res.end('{"results":[]}');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, server, calls, breakIt: (what) => (broken = what) };
};
