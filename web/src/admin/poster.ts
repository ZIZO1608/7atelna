import { h, render } from 'preact';
import type { Say } from '../lib/lang.ts';
import { Logo } from '../ui/Logo.tsx';
import { qrPath } from '../ui/Qr.tsx';

const SIDE = 1200;

/** The QR as a picture for WhatsApp, a story or a design program. */
export const savePicture = async (link: string, code: string): Promise<void> => {
  const { size, path } = qrPath(link);
  const canvas = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE });
  const c = canvas.getContext('2d');
  if (!c) return;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, SIDE, SIDE);
  c.scale(SIDE / size, SIDE / size);
  c.fillStyle = '#2a0612';
  c.fill(new Path2D(path));
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: `hattelna-${code}.png` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

/** Fills a page with the poster and opens the print window. From there it can also be saved as a PDF. */
export const printPoster = ({ name, link, t }: { name: string; link: string; t: Say }): void => {
  document.querySelector('.poster')?.remove();
  const { size, path } = qrPath(link);
  const poster = document.createElement('section');
  poster.className = 'poster';
  poster.innerHTML = `
    <div class="poster-tape">
      <h2></h2>
      <div class="poster-band"><svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#2a0612"/></svg></div>
      <p></p>
      <bdi dir="ltr"></bdi>
    </div>
    <h1></h1>
    <footer></footer>`;
  // Names are typed by people, so they go in as text, never as HTML.
  const put = (selector: string, text: string) => {
    const spot = poster.querySelector(selector);
    if (spot) spot.textContent = text;
  };
  put('h2', t('posterTitle'));
  put('p', t('posterText'));
  put('bdi', link.replace(/^https?:\/\//, ''));
  put('h1', name);
  const foot = poster.querySelector('footer');
  if (foot) render(h(Logo, { name: t('brand') }), foot);
  document.body.append(poster);
  // The poster is hidden until it prints, so its fonts have to be asked for by name.
  const fonts = ['700 40px "Aref Ruqaa"', '400 40px "Caveat Brush"', '700 40px "Alexandria Variable"', '600 20px "Readex Pro Variable"'];
  void Promise.allSettled(fonts.map((font) => document.fonts.load(font, `${poster.textContent}`))).then(() => window.print());
};
