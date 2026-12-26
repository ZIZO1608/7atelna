import { Failure } from '../lib/api.ts';

/** Sharp enough for a TV, small enough for a phone on mobile data. */
const MOST = 480;
const DARK = '#2a0612';

/** A white logo without a background would vanish on the white tile it is shown on. */
const isPale = (pixels: Uint8ClampedArray): boolean => {
  let [seen, light] = [0, 0];
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = (pixels[i + 3] ?? 0) / 255;
    seen += alpha;
    light += (alpha * ((pixels[i] ?? 0) * 0.3 + (pixels[i + 1] ?? 0) * 0.59 + (pixels[i + 2] ?? 0) * 0.11)) / 255;
  }
  const clear = seen < (pixels.length / 4) * 0.9;
  return clear && seen > 0 && light / seen > 0.8;
};

const open = async (file: File): Promise<HTMLImageElement> => {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    // It is decoded by now, or never will be.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
};

/** Draws the picture again, small and as pixels only, and hands it to the server. Answers with its name there. */
export const sendLogo = async (file: File): Promise<string> => {
  const image = await open(file);
  // A drawing (SVG) may not say how large it is.
  const [width, height] = [image.naturalWidth || MOST, image.naturalHeight || MOST];
  const scale = Math.min(MOST / width, MOST / height, file.type === 'image/svg+xml' ? Infinity : 1);
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) });
  const c = canvas.getContext('2d');
  if (!c) throw new Error('no canvas');
  c.drawImage(image, 0, 0, canvas.width, canvas.height);
  if (isPale(c.getImageData(0, 0, canvas.width, canvas.height).data)) {
    c.globalCompositeOperation = 'destination-over';
    c.fillStyle = DARK;
    c.fillRect(0, 0, canvas.width, canvas.height);
  }
  const bytes = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!bytes) throw new Error('no picture');
  const response = await fetch('/api/admin/logos', { method: 'POST', body: bytes });
  if (!response.ok) throw new Failure('server');
  return ((await response.json()) as { logo: string }).logo;
};
