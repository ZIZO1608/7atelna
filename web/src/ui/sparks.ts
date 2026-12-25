import type { CardDesign } from '../../../shared/types.ts';

type Bit = { x: number; y: number; vx: number; vy: number; size: number; color: string; turn: number; spin: number; age: number; life: number; sway: number };

export const COLORS: Record<CardDesign, string[]> = {
  birthday: ['#ffc43a', '#ff5d3f', '#17c3b2', '#ffeedb', '#3f62f5', '#ff80ae'],
  wedding: ['#ffeedb', '#ff80ae', '#ffd2c4', '#ffc43a'],
  love: ['#ff80ae', '#e0314b', '#ffeedb', '#ffb62e'],
  newyear: ['#ffc43a', '#ff80ae', '#17c3b2', '#ffeedb', '#ff5d3f'],
  eid: ['#ffc43a', '#ffeedb', '#ffb62e'],
};
const MOST = 260;
/** Enough for a wall. A 4K TV on an old laptop should not have to paint every pixel. */
const WIDEST = 1280;

const any = (from: number, to: number): number => from + Math.random() * (to - from);

/** Paints one bit, centred on 0,0. */
export const paint: Record<CardDesign, (c: CanvasRenderingContext2D, bit: Bit) => void> = {
  // The width breathes, so flat paper seems to tumble.
  birthday: (c, { size, age }) => c.fillRect(-size / 2, -size / 4, size * Math.abs(Math.cos(age * 5)) + 1, size / 2),
  wedding: (c, { size }) => {
    c.beginPath();
    c.ellipse(0, 0, size * 0.7, size * 0.38, 0, 0, Math.PI * 2);
    c.fill();
  },
  love: (c, { size: s }) => {
    c.beginPath();
    c.moveTo(0, s * 0.5);
    c.bezierCurveTo(-s, -s * 0.1, -s * 0.45, -s * 0.75, 0, -s * 0.25);
    c.bezierCurveTo(s * 0.45, -s * 0.75, s, -s * 0.1, 0, s * 0.5);
    c.fill();
  },
  newyear: (c, { size }) => {
    c.beginPath();
    c.arc(0, 0, size * 0.32, 0, Math.PI * 2);
    c.fill();
  },
  eid: (c, { size: s }) => {
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? s * 0.2 : s * 0.65;
      c.lineTo(Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r);
    }
    c.fill();
  },
};

/** Confetti, petals, hearts, fireworks or stars, for as long as the card is open. Returns the way to stop it. */
export const startSparks = (canvas: HTMLCanvasElement, design: CardDesign, forMs: number): (() => void) => {
  const c = canvas.getContext('2d');
  if (!c || matchMedia('(prefers-reduced-motion: reduce)').matches) return () => undefined;
  const { clientWidth, clientHeight } = canvas;
  const scale = Math.min(window.devicePixelRatio || 1, WIDEST / Math.max(clientWidth, 1));
  const w = (canvas.width = Math.round(clientWidth * scale));
  const h = (canvas.height = Math.round(clientHeight * scale));
  /** One hundredth of the longer side, so a phone and a wall look alike. */
  const u = Math.max(w, h) / 100;
  const bits: Bit[] = [];

  const add = (bit: Partial<Bit> & Pick<Bit, 'x' | 'y' | 'vx' | 'vy'>) => {
    if (bits.length >= MOST) return;
    const colors = COLORS[design];
    bits.push({ size: any(1.1, 2.2) * u, color: colors[Math.floor(Math.random() * colors.length)] ?? '#fff', turn: any(0, 6.3), spin: any(-3, 3), age: 0, life: any(5, 8), sway: 0, ...bit });
  };
  const cannons = (n: number) => {
    for (let i = 0; i < n; i++) {
      const left = i % 2 === 0;
      add({ x: left ? 0 : w, y: h * 0.95, vx: (left ? 1 : -1) * any(10, 75) * u, vy: -any(80, 175) * (h / 100) });
    }
  };
  const firework = () => {
    const [x, y, color] = [any(0.1, 0.9) * w, any(0.08, 0.4) * h, COLORS.newyear[Math.floor(Math.random() * COLORS.newyear.length)]];
    const speed = any(14, 24) * u;
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      const v = speed * (i % 2 ? 1 : 0.6);
      add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, size: any(1, 1.8) * u, color, life: any(1.2, 1.9) });
    }
  };
  const fall = () => add({ x: any(0, w), y: -2 * u, vx: any(-2, 2) * u, vy: any(7, 13) * u, sway: any(2, 5) * u, life: 12 });
  const rise = () => add({ x: any(0, w), y: h + 2 * u, vx: 0, vy: -any(8, 17) * u, sway: any(1, 4) * u, spin: 0, turn: any(-0.3, 0.3), size: any(1.4, 3.6) * u, life: any(4, 8) });

  /** Seconds between new bits, and what each beat adds. */
  const [every, beat]: [number, () => void] = {
    birthday: [2.6, () => cannons(70)] as [number, () => void],
    wedding: [0.09, fall] as [number, () => void],
    love: [0.13, rise] as [number, () => void],
    newyear: [0.55, firework] as [number, () => void],
    eid: [0.1, rise] as [number, () => void],
  }[design];
  const gravity = { birthday: 22, wedding: 0, love: 0, newyear: 9, eid: 0 }[design] * u;
  const drag = { birthday: 1.1, wedding: 0, love: 0, newyear: 1.5, eid: 0 }[design];

  const began = performance.now();
  let before = began;
  let due = 0;
  let loop = 0;
  const draw = (now: number) => {
    const dt = Math.min(0.05, (now - before) / 1000);
    before = now;
    due -= dt;
    if (due <= 0 && now - began < forMs) {
      beat();
      due = every;
    }
    c.clearRect(0, 0, w, h);
    for (let i = bits.length - 1; i >= 0; i--) {
      const bit = bits[i] as Bit;
      bit.age += dt;
      const slow = Math.max(0, 1 - drag * dt);
      bit.vx *= slow;
      bit.vy = bit.vy * slow + gravity * dt;
      bit.x += (bit.vx + Math.sin(bit.age * 2 + bit.size) * bit.sway) * dt;
      bit.y += bit.vy * dt;
      bit.turn += bit.spin * dt;
      if (bit.age > bit.life || bit.y > h + 5 * u || bit.y < -30 * u) {
        bits.splice(i, 1);
        continue;
      }
      c.save();
      c.globalAlpha = Math.min(1, (bit.life - bit.age) * 1.5);
      c.fillStyle = bit.color;
      c.translate(bit.x, bit.y);
      c.rotate(bit.turn);
      paint[design](c, bit);
      c.restore();
    }
    if (bits.length || now - began < forMs) loop = requestAnimationFrame(draw);
  };
  loop = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(loop);
};
