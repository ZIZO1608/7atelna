import type { Recap, Song } from '../../../shared/types.ts';
import type { Say } from './lang.ts';
import { box, colorsOf, CREAM, display, H, hand, INK, signOff, text, W, writeLine } from './story.ts';

type Night = { recap: Recap; party: string; t: Say; site: string; rtl: boolean; color: number };

const ROWS = 7;

/** What goes on the paper: the songs that played, the most wanted first. If none did, what people wanted. */
const listOf = ({ played, top }: Recap): Song[] => (played.length ? [...played].sort((a, b) => b.votes - a.votes || a.changedAt - b.changedAt) : top).slice(0, ROWS);

/** The night as a 1080×1920 picture: the paper out of a mixtape's case, written by hand. */
export const drawRecapStory = async ({ recap, party, t, site, rtl, color }: Night): Promise<Blob> => {
  const songs = listOf(recap);
  const written = songs.map((song) => song.title + song.artist).join('');
  await Promise.all([
    document.fonts.load(display(100), t('recapTitle') + party + 'A0'),
    document.fonts.load('100px "Caveat Brush"', written),
    document.fonts.load(hand('ا')(100), written),
    document.fonts.load(text(40), written + site + t('recapVotes')),
  ]);
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const c = canvas.getContext('2d');
  if (!c) throw new Error('no canvas');
  const { shell, edge, s1, s2, s3, on } = colorsOf(color);
  const stripes = [s1, s2, s3];

  c.fillStyle = shell;
  c.fillRect(0, 0, W, H);
  stripes.forEach((stripe, i) => {
    c.fillStyle = stripe;
    c.fillRect(0, 300 + i * 56, W, 56);
  });
  c.direction = rtl ? 'rtl' : 'ltr';
  c.textBaseline = 'alphabetic';
  c.textAlign = 'center';
  c.fillStyle = on;
  writeLine(c, t('recapTitle'), W / 2, 240, display, 128, W - 140);

  // The paper, folded once like the one in a cassette's case.
  const [x, y, w, h] = [70, 380, W - 140, 1000];
  c.save();
  c.shadowColor = 'rgb(0 0 0 / 0.35)';
  c.shadowBlur = 60;
  c.shadowOffsetY = 24;
  box(c, x, y, w, h, 36, edge);
  c.restore();
  box(c, x, y, w, h, 36, CREAM);
  c.fillStyle = INK;
  writeLine(c, party, W / 2, y + 112, display, 68, w - 120);
  stripes.forEach((stripe, i) => {
    c.fillStyle = stripe;
    c.fillRect(x, y + 152 + i * 12, w, 12);
  });

  const step = 110;
  const [near, far] = rtl ? [x + w - 60, x + 60] : [x + 60, x + w - 60];
  const inward = rtl ? -1 : 1;
  songs.forEach((song, i) => {
    const line = y + 288 + i * step;
    c.textAlign = rtl ? 'right' : 'left';
    c.fillStyle = edge;
    c.font = display(52);
    c.fillText(String(i + 1), near, line);
    c.fillStyle = INK;
    // Both hands, because a list mixes the two alphabets.
    writeLine(c, song.title, near + inward * 70, line - (song.artist ? 14 : 0), (size) => `${size}px "Caveat Brush", "Aref Ruqaa", cursive`, 56, w - 320);
    if (song.artist) {
      c.globalAlpha = 0.7;
      writeLine(c, song.artist, near + inward * 70, line + 26, text, 30, w - 320);
      c.globalAlpha = 1;
    }
    c.textAlign = rtl ? 'left' : 'right';
    c.font = display(48);
    c.fillText(String(song.votes), far, line);
  });

  c.textAlign = 'center';
  c.fillStyle = on;
  const numbers: [number, string][] = [
    [recap.requests, t('recapRequests')],
    [recap.votes, t('recapVotes')],
    [recap.guests, t('recapGuests')],
  ];
  numbers.forEach(([n, what], i) => {
    const middle = W / 2 + (i - 1) * 310 * inward;
    c.font = display(78);
    c.fillText(String(n), middle, 1500);
    writeLine(c, what, middle, 1552, text, 32, 290);
  });
  signOff(c, t('brand'), site);
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('no picture'))), 'image/png'));
};
