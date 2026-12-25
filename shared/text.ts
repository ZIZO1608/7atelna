/** Everything that touches words people typed, or titles that came from a site or a file. */

const BIDI_AND_INVISIBLE = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u00AD]/g;

/** Makes typed text safe to show to other people: no control characters, no stacked accents, a hard length. */
export const cleanText = (value: unknown, max: number): string => {
  if (typeof value !== 'string') return '';
  const text = value
    .slice(0, max * 8)
    .normalize('NFC')
    .replace(BIDI_AND_INVISIBLE, '')
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/(\p{M}{2})\p{M}+/gu, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return [...text].slice(0, max).join('').trim();
};

/** Folds spelling differences away, so "أنا" and "انا", or "Beyoncé" and "beyonce", compare equal. */
export const fold = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[ٱآ]/g, 'ا')
    .replace(/[ىیې]/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/[ةہە]/g, 'ه')
    .replace(/ـ/g, '')
    .replace(/['’`´ʼ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Two requests with the same key are the same song. */
export const songKey = (title: string, artist: string): string => `${fold(title)}|${fold(artist)}`;

const NOISE =
  /official|video|audio|lyric|clip|visuali[sz]er|remaster|\bm\/?v\b|\bhd\b|\bhq\b|\b4k\b|\b8k\b|kbps|full\s+song|explicit|prod\.?\s|with\s+lyrics|كليب|فيديو|حصري|كلمات|الرسمي|أوديو|اوديو|جودة عالية/iu;

/** Drops "(Official Video)", "[4K]", "| فيديو كليب" and the like, and keeps "(Remix)" or "(Live)". */
export const stripNoise = (title: string): string =>
  title
    .replace(/[([{【]([^)\]}】]*)[)\]}】]/gu, (whole, inside: string) => (NOISE.test(inside) ? ' ' : whole))
    .split(/\s+[|│｜]+\s+|\s*\/\/\s*/u)
    .filter((part, i) => i === 0 || !NOISE.test(part))
    .join(' | ')
    .replace(/\s+/g, ' ')
    .replace(/[\s\-–—|]+$/u, '')
    .trim();

/** "Artist - Title (Official Video)" as sites write it, turned into its two halves. */
export const splitTitle = (raw: string, channel = ''): { title: string; artist: string } => {
  const text = stripNoise(raw);
  const owner = channel.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();
  const dash = text.match(/^(.+?)\s+[-–—]\s+(.+)$/u);
  if (!dash?.[1] || !dash[2]) return { title: text, artist: owner };
  const [left, right] = [dash[1].trim(), dash[2].trim()];
  // Some channels write "Title - Artist". The channel name settles which half is the artist.
  if (owner && fold(right) === fold(owner)) return { title: left, artist: right };
  return { title: right, artist: left };
};

const SITE_TAGS =
  /[([{]?\s*(?:www\.)?[\w-]+\.(?:com|net|org|cc|io|me|is|to|mobi|info|app|pro|xyz|co)\b\s*[)\]}]?/giu;

/** "03 - amr_diab - tamally_maak (320 kbps) [y2mate.com].mp3" → "amr diab - tamally maak" */
export const titleFromFileName = (fileName: string): { title: string; artist: string } => {
  const base = fileName
    .replace(/^.*[\\/]/, '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/_/g, ' ')
    .replace(SITE_TAGS, ' ')
    .replace(/[([{]?\s*\d{2,3}\s*k(?:bps)?\s*[)\]}]?/giu, ' ')
    .replace(/^\s*\d{1,3}\s*[-.)]\s*/, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—]+|[\s\-–—]+$/gu, '')
    .trim();
  return splitTitle(base);
};

/** WhatsApp and recorder names say nothing about the song. */
const EMPTY_NAME =
  /^(?:whatsapp (?:audio|ptt|video)\b.*|(?:new )?(?:aud|ptt|vid|wa|audio|record(?:ing)?|track|untitled|unknown|file|music|song|voice)[\s\d.-]*(?:wa\d+)?|[\s\d.-]+)$/i;

export const saysNothing = (title: string): boolean => EMPTY_NAME.test(title);

/** A name Windows, macOS and every DJ program accept, with Arabic kept as it is. */
export const safeFileName = (artist: string, title: string, ext: string): string => {
  const name = [artist, title]
    .filter(Boolean)
    .join(' - ')
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '');
  const short = [...name].slice(0, 110).join('').trim() || 'song';
  return `${/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(short) ? `${short}_` : short}.${ext}`;
};
