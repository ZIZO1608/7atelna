import { render } from 'preact';
import type { CardDesign, CardWords } from '../../../shared/types.ts';
import { CARD_TAPE, CardArt } from '../ui/CardArt.tsx';
import { isArabic, WISH } from '../ui/CardShow.tsx';
import { COLORS, paint } from '../ui/sparks.ts';
import { say } from './lang.ts';
import { box, colorsOf, CREAM, display, fit, H, hand, INK, signOff, text, W } from './story.ts';

/** The card's picture as an image a canvas can draw. */
const artOf = async (design: CardDesign, size: number): Promise<HTMLImageElement> => {
  const holder = document.createElement('div');
  render(<CardArt design={design} />, holder);
  const svg = holder.querySelector('svg') as SVGSVGElement;
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.outerHTML)}`;
  render(null, holder);
  // Not decode(): some Safari versions refuse it for SVG.
  await new Promise((done, fail) => {
    image.onload = done;
    image.onerror = fail;
  });
  return image;
};

/** Breaks words into lines. A single word wider than the paper is cut where it has to be. */
const linesOf = (c: CanvasRenderingContext2D, words: string, width: number): string[] => {
  const lines: string[] = [];
  let line = '';
  for (const word of words.split(' ')) {
    const longer = line ? `${line} ${word}` : word;
    if (c.measureText(longer).width <= width) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const letter of word) {
      if (line && c.measureText(line + letter).width > width) {
        lines.push(line);
        line = '';
      }
      line += letter;
    }
  }
  return [...lines, line];
};

/** The same scatter every time, so a card saved twice is the same picture. */
const chance = (seed: number): number => {
  const n = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return n - Math.floor(n);
};

/** A greeting card as a 1080×1920 picture, ready for an Instagram or WhatsApp story. */
export const drawCardStory = async ({ card, party, brand, site }: { card: CardWords; party: string; brand: string; site: string }): Promise<Blob> => {
  const lang = isArabic(card.text) ? 'ar' : 'en';
  const start = lang === 'ar' ? 'right' : 'left';
  const end = lang === 'ar' ? 'left' : 'right';
  const wish = say(lang, WISH[card.design]);
  const to = card.to && say(lang, 'cardFor', { name: card.to });
  const from = card.from && say(lang, 'by', { name: card.from });
  // Both hands, because one message can mix the two alphabets.
  const ink = (size: number) => `${size}px "Caveat Brush", "Aref Ruqaa", cursive`;
  const written = `${card.text} ${from}`;
  const [art] = await Promise.all([
    artOf(card.design, 520),
    document.fonts.load(display(100), wish + to + party),
    document.fonts.load('100px "Caveat Brush"', written),
    document.fonts.load(hand('ا')(100), written),
    document.fonts.load(text(40), site),
  ]);

  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const c = canvas.getContext('2d');
  if (!c) throw new Error('no canvas');
  const { shell, edge, s1, s2, s3, on } = colorsOf(CARD_TAPE[card.design]);
  const stripes = [s1, s2, s3];

  c.fillStyle = shell;
  c.fillRect(0, 0, W, H);
  const colors = COLORS[card.design].filter((color) => color !== shell);
  for (let i = 0; i < 46; i++) {
    c.save();
    c.translate(chance(i) * W, chance(i + 100) * 900);
    if (card.design !== 'love') c.rotate(chance(i + 200) * Math.PI);
    c.fillStyle = colors[i % colors.length] ?? CREAM;
    const size = 26 + chance(i + 300) * 30;
    paint[card.design](c, { x: 0, y: 0, vx: 0, vy: 0, size, color: '', turn: 0, spin: 0, age: 0, life: 1, sway: 0 });
    c.restore();
  }

  const [x, y, w, h] = [70, 860, W - 140, 580];
  const band = y + h / 2 - 150;
  stripes.forEach((stripe, i) => {
    c.fillStyle = stripe;
    c.fillRect(0, band + i * 100, W, 100);
  });

  c.direction = lang === 'ar' ? 'rtl' : 'ltr';
  c.textBaseline = 'alphabetic';
  c.textAlign = 'center';
  c.fillStyle = on;
  fit(c, wish, display, 136, W - 140);
  // A rim of the card's own colour keeps the sparks away from the letters.
  c.strokeStyle = shell;
  c.lineWidth = 34;
  c.lineJoin = 'round';
  c.strokeText(wish, W / 2, 270);
  c.fillText(wish, W / 2, 270);
  c.drawImage(art, W / 2 - 260, 318, 520, 520);

  // The paper, with the tape's stripes along its foot.
  c.save();
  c.shadowColor = 'rgb(0 0 0 / 0.35)';
  c.shadowBlur = 60;
  c.shadowOffsetY = 24;
  box(c, x, y, w, h, 36, edge);
  c.restore();
  box(c, x, y, w, h, 36, CREAM);
  stripes.forEach((stripe, i) => {
    c.fillStyle = stripe;
    c.fillRect(x, y + h - 62 + i * 10, w, 10);
  });

  c.fillStyle = INK;
  const [near, far] = lang === 'ar' ? [x + w - 60, x + 60] : [x + 60, x + w - 60];
  let top = y + 40;
  let bottom = y + h - 80;
  if (to) {
    c.textAlign = start;
    fit(c, to, display, 60, w - 120);
    c.fillText(to, near, y + 96);
    top = y + 142;
  }
  if (from) {
    c.textAlign = end;
    fit(c, from, ink, 58, w - 120);
    c.fillText(from, far, bottom - 16);
    bottom -= 80;
  }
  // As large as fits. Arabic handwriting is tall, so its lines need more air.
  const air = lang === 'ar' ? 1.45 : 1.2;
  let size = 128;
  let lines: string[];
  do {
    size -= 4;
    c.font = ink(size);
    lines = linesOf(c, card.text, w - 120);
  } while (lines.length * size * air > bottom - top && size > 40);
  c.textAlign = 'center';
  const first = (top + bottom - lines.length * size * air) / 2 + size * (air / 2 + 0.3);
  lines.forEach((line, i) => c.fillText(line, W / 2, first + i * size * air));

  c.fillStyle = on;
  fit(c, party, display, 76, W - 140);
  c.fillText(party, W / 2, 1548);
  signOff(c, brand, site);
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('no picture'))), 'image/png'));
};
