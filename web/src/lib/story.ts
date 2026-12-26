import type { Song } from '../../../shared/types.ts';
import { paintLogo } from './logo.ts';

type Story = { song: Song; party: string; from: string; line: string; brand: string; site: string; rtl: boolean };

export const W = 1080;
export const H = 1920;
export const CREAM = '#ffeedb';
export const INK = '#2a0612';

/** Reads the tape's colours from the stylesheet, so a story always matches the screen. */
export const colorsOf = (tape: number) => {
  const probe = document.createElement('i');
  probe.dataset.tape = String(tape);
  document.body.append(probe);
  const style = getComputedStyle(probe);
  const read = (name: string) => style.getPropertyValue(name).trim();
  const colors = { shell: read('--shell'), edge: read('--edge'), s1: read('--s1'), s2: read('--s2'), s3: read('--s3'), on: read('--on') };
  probe.remove();
  return colors;
};

export const box = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) => {
  c.fillStyle = fill;
  c.beginPath();
  // Not roundRect: iPhones on iOS 15 do not have it.
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
  c.fill();
};

const isArabic = (text: string): boolean => /[\u0600-\u06ff]/.test(text);

type Font = (size: number) => string;

const isWider = (c: CanvasRenderingContext2D, words: string, width: number): boolean => c.measureText(words).width > width;

/** Shrinks a line until it fits its space. */
export const fit = (c: CanvasRenderingContext2D, words: string, font: Font, size: number, width: number): number => {
  let now = size;
  do c.font = font(now);
  while (isWider(c, words, width) && (now -= 4) > 30);
  return now;
};

/** Ends a line with "…" where its space ends. */
const cut = (c: CanvasRenderingContext2D, words: string, width: number): string => {
  if (!isWider(c, words, width)) return words;
  const letters = [...words];
  while (letters.length > 1 && isWider(c, `${letters.join('').trimEnd()}…`, width)) letters.pop();
  return `${letters.join('').trimEnd()}…`;
};

/** Writes one line, as large as its space allows but no larger than `size`. */
export const writeLine = (c: CanvasRenderingContext2D, words: string, x: number, y: number, font: Font, size: number, width: number): void => {
  fit(c, words, font, size, width);
  c.fillText(cut(c, words, width), x, y);
};

const TWO_LINES = 58;

/** Writes the song's title: large on one line, or on two when it is a long one. */
const writeTitle = (c: CanvasRenderingContext2D, title: string, x: number, y: number, font: Font, width: number): void => {
  let size = 104;
  do c.font = font(size);
  while (isWider(c, title, width) && (size -= 4) >= TWO_LINES);
  if (size >= TWO_LINES) return c.fillText(title, x, y + size * 0.52);

  c.font = font(TWO_LINES);
  const rest = title.split(' ');
  let first = rest.shift() ?? '';
  while (rest[0] !== undefined && !isWider(c, `${first} ${rest[0]}`, width)) first += ` ${rest.shift()}`;
  c.fillText(cut(c, first, width), x, y + 14);
  c.fillText(cut(c, rest.join(' '), width), x, y + 78);
};

export const display = (size: number): string => `700 ${size}px "Alexandria Variable", sans-serif`;
export const text = (size: number, weight = 500): string => `${weight} ${size}px "Readex Pro Variable", sans-serif`;
export const hand = (words: string) => (size: number): string => (isArabic(words) ? `700 ${size}px "Aref Ruqaa", serif` : `400 ${size}px "Caveat Brush", cursive`);

/** The logo and the address at the foot of every story. */
export const signOff = (c: CanvasRenderingContext2D, brand: string, site: string): void => {
  box(c, W / 2 - 300, 1616, 600, 188, 60, INK);
  paintLogo(c, brand, W / 2, isArabic(brand) ? 1642 : 1662, isArabic(brand) ? 88 : 48);
  c.fillStyle = CREAM;
  c.textAlign = 'center';
  c.direction = 'ltr';
  c.font = text(30);
  c.fillText(site, W / 2, 1778);
};

const reel = (c: CanvasRenderingContext2D, x: number, y: number, pack: number) => {
  const disc = (r: number, fill: string) => {
    c.fillStyle = fill;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };
  disc(pack, '#7a3a2a');
  disc(37, CREAM);
  disc(23, INK);
  c.fillStyle = CREAM;
  for (let i = 0; i < 6; i++) {
    c.save();
    c.translate(x, y);
    c.rotate((i * Math.PI) / 3 + 0.25);
    c.fillRect(-4, -25, 8, 13);
    c.restore();
  }
};

/** A 1080×1920 picture of the tape, ready for an Instagram or WhatsApp story. */
export const drawStory = async ({ song, party, from, line, brand, site, rtl }: Story): Promise<Blob> => {
  await Promise.all([
    document.fonts.load(display(100), line + party),
    document.fonts.load(hand(song.title)(100), song.title),
    document.fonts.load(text(40), song.artist + from + site),
  ]);

  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const c = canvas.getContext('2d');
  if (!c) throw new Error('no canvas');
  const { shell, edge, s1, s2, s3, on } = colorsOf(song.color);

  // The room, with the tape's stripes running right across it.
  c.fillStyle = shell;
  c.fillRect(0, 0, W, H);
  const band = 872;
  [s1, s2, s3].forEach((stripe, i) => {
    c.fillStyle = stripe;
    c.fillRect(0, band + i * 66, W, 66);
  });

  c.direction = rtl ? 'rtl' : 'ltr';
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.fillStyle = on;
  writeLine(c, line, W / 2, 420, display, 112, W - 140);

  // The tape.
  const [x, y, w] = [90, 600, W - 180];
  const h = 620;
  c.save();
  c.shadowColor = 'rgb(0 0 0 / 0.35)';
  c.shadowBlur = 60;
  c.shadowOffsetY = 24;
  box(c, x, y, w, h, 40, edge);
  c.restore();
  box(c, x + 8, y + 8, w - 16, h - 16, 33, shell);
  box(c, x + 50, y + 44, w - 100, 440, 20, CREAM);
  [s1, s2, s3].forEach((stripe, i) => {
    c.fillStyle = stripe;
    c.fillRect(x + 50, band + i * 66, w - 100, 66);
  });
  box(c, W / 2 - 250, band + 14, 500, 170, 85, INK);
  box(c, W / 2 - 56, band + 58, 112, 82, 12, '#571230');
  reel(c, W / 2 - 145, band + 99, 62);
  reel(c, W / 2 + 145, band + 99, 48);
  c.fillStyle = edge;
  c.beginPath();
  c.moveTo(x + 190, y + h - 8);
  c.lineTo(x + 215, y + h - 92);
  c.lineTo(x + w - 215, y + h - 92);
  c.lineTo(x + w - 190, y + h - 8);
  c.fill();

  const inside = w - 170;
  const start = isArabic(song.title) ? x + w - 85 : x + 85;
  c.textAlign = isArabic(song.title) ? 'right' : 'left';
  c.direction = isArabic(song.title) ? 'rtl' : 'ltr';
  c.fillStyle = INK;
  writeTitle(c, song.title, start, y + 96, hand(song.title), inside);
  if (song.artist) {
    c.globalAlpha = 0.75;
    writeLine(c, song.artist, start, y + 238, text, 44, inside);
    c.globalAlpha = 1;
  }

  c.direction = rtl ? 'rtl' : 'ltr';
  c.textAlign = 'center';
  c.fillStyle = on;
  writeLine(c, party, W / 2, 1420, display, 78, W - 140);
  if (from) writeLine(c, from, W / 2, 1500, text, 46, W - 200);
  signOff(c, brand, site);

  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('no picture'))), 'image/png'));
};
