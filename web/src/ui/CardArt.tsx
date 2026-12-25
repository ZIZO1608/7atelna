import type { CardDesign } from '../../../shared/types.ts';

/** Each occasion has its own tape colour. */
export const CARD_TAPE: Record<CardDesign, number> = { birthday: 1, wedding: 7, love: 5, newyear: 3, eid: 0 };

const INK = '#2a0612';
const CREAM = '#ffeedb';
const GOLD = '#ffc43a';
const RED = '#e0314b';
const PINK = '#ff80ae';
const TEAL = '#17c3b2';
const ORANGE = '#ff5d3f';

const Cake = () => (
  <>
    {[70, 100, 130].map((x, i) => (
      <g key={x}>
        <rect x={x - 4} y="48" width="8" height="32" rx="2" fill={[TEAL, CREAM, GOLD][i]} />
        <path class="art-flame" style={{ animationDelay: `${i * -0.23}s` }} d={`M${x} 22c7 9 9 13 9 17a9 9 0 0 1-18 0c0-4 2-8 9-17z`} fill={GOLD} />
        <circle cx={x} cy="40" r="4" fill={ORANGE} />
      </g>
    ))}
    <rect x="48" y="78" width="104" height="44" rx="10" fill={CREAM} />
    <path d="M48 88a10 10 0 0 1 10-10h84a10 10 0 0 1 10 10v8c0 9-13 9-13 0 0 14-17 14-17 0 0 9-15 9-15 0 0 16-18 16-18 0 0 9-14 9-14 0 0 12-14 12-14 0 0 9-13 9-13 0z" fill={RED} />
    <rect x="28" y="118" width="144" height="54" rx="12" fill={GOLD} />
    <path d="M28 136h144v14H28z" fill={ORANGE} />
    <path d="M28 150h144v8H28z" fill={TEAL} />
    <rect x="14" y="170" width="172" height="12" rx="6" fill={INK} />
  </>
);

const Flower = ({ x, y, r, fill }: { x: number; y: number; r: number; fill: string }) => (
  <g transform={`translate(${x} ${y})`}>
    {[0, 72, 144, 216, 288].map((a) => (
      <circle key={a} r={r * 0.6} cy={-r * 0.72} fill={fill} transform={`rotate(${a})`} />
    ))}
    <circle r={r * 0.42} fill={GOLD} />
  </g>
);

const Rings = () => (
  <>
    <path d="M22 150c26 26 130 26 156 0" fill="none" stroke="#5e8d3a" stroke-width="7" stroke-linecap="round" />
    <circle cx="76" cy="98" r="40" fill="none" stroke="#e0952a" stroke-width="13" />
    <circle cx="124" cy="98" r="40" fill="none" stroke={GOLD} stroke-width="13" />
    {/* The first ring passes over the second once, so they are linked. */}
    <path d="M110 77a40 40 0 0 1 5 29" fill="none" stroke="#e0952a" stroke-width="13" />
    <g class="art-shine">
      <path d="M108 22h32l12 14-28 26-28-26z" fill="#8fe6f2" />
      <path d="M96 36h56l-28 26z" fill={TEAL} />
      <path d="M113 36h22l-11 26z" fill="#d5f8fb" />
    </g>
    <Flower x={34} y={150} r={19} fill={PINK} />
    <Flower x={68} y={167} r={16} fill={ORANGE} />
    <Flower x={100} y={172} r={20} fill={RED} />
    <Flower x={134} y={167} r={16} fill={PINK} />
    <Flower x={168} y={150} r={19} fill={ORANGE} />
  </>
);

/** A heart with a cassette's window in it. */
const Heart = () => (
  <g class="art-beat">
    <path d="M100 180C38 134 16 104 16 72c0-28 21-48 46-48 16 0 30 8 38 21 8-13 22-21 38-21 25 0 46 20 46 48 0 32-22 62-84 108z" fill={RED} />
    <path d="M30 60h140l4 12H26z" fill={GOLD} />
    <path d="M26 72h148l-3 12H29z" fill={PINK} />
    <path d="M29 84h142l-5 12H34z" fill={CREAM} />
    <rect x="46" y="58" width="108" height="42" rx="21" fill={INK} />
    {[70, 130].map((x) => (
      <g key={x} transform={`translate(${x} 79)`}>
        <g class="hub">
          <circle r="14" fill={CREAM} />
          <circle r="8.500" fill={INK} />
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <rect key={a} x="-1.500" y="-9" width="3" height="5" fill={CREAM} transform={`rotate(${a})`} />
          ))}
        </g>
      </g>
    ))}
  </g>
);

const Midnight = () => (
  <>
    {[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => (
      <path key={a} d="M96 24l4-22 4 22z" fill={[GOLD, PINK, TEAL, ORANGE][i % 4]} transform={`rotate(${a + 22.500} 100 100)`} />
    ))}
    <circle cx="100" cy="100" r="70" fill={GOLD} />
    <circle cx="100" cy="100" r="58" fill={CREAM} />
    {Array.from({ length: 12 }, (_, i) => (
      <rect key={i} x="97.500" y="47" width="5" height={i % 3 ? 7 : 13} rx="2" fill={INK} transform={`rotate(${i * 30} 100 100)`} />
    ))}
    <g class="art-hour">
      <rect x="96" y="70" width="8" height="34" rx="4" fill={INK} />
    </g>
    <g class="art-minute">
      <rect x="97.500" y="56" width="5" height="48" rx="2.500" fill={RED} />
    </g>
    <circle cx="100" cy="100" r="7" fill={INK} />
  </>
);

const Star = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <path class="art-twinkle" style={{ animationDelay: `${-x / 60}s` }} d={`M${x} ${y - r}l${r * 0.28} ${r * 0.72} ${r * 0.72} ${r * 0.28}-${r * 0.72} ${r * 0.28}-${r * 0.28} ${r * 0.72}-${r * 0.28}-${r * 0.72}-${r * 0.72}-${r * 0.28} ${r * 0.72}-${r * 0.28}z`} fill={CREAM} />
);

const Lantern = () => (
  <>
    <path d="M118 22a78 78 0 1 0 52 122A66 66 0 1 1 118 22z" fill={GOLD} />
    <Star x={42} y={34} r={15} />
    <Star x={176} y={46} r={18} />
    <Star x={178} y={112} r={11} />
    <g class="art-swing">
      <path d="M120 24v34" stroke={INK} stroke-width="3" />
      <path d="M106 72c0-10 6-16 14-16s14 6 14 16z" fill={ORANGE} />
      <rect x="100" y="70" width="40" height="8" rx="3" fill={INK} />
      <path d="M102 78h36l6 22-10 28h-28l-10-28z" fill={ORANGE} />
      <path class="art-glow" d="M120 82c9 10 12 16 12 24a12 12 0 0 1-24 0c0-8 3-14 12-24z" fill="#fff0a8" />
      <rect x="102" y="126" width="36" height="8" rx="3" fill={INK} />
      <path d="M120 134v18" stroke={INK} stroke-width="3" />
      <circle cx="120" cy="154" r="5" fill={ORANGE} />
    </g>
  </>
);

const ART: Record<CardDesign, () => preact.JSX.Element> = { birthday: Cake, wedding: Rings, love: Heart, newyear: Midnight, eid: Lantern };

export const CardArt = ({ design }: { design: CardDesign }) => {
  const Picture = ART[design];
  return (
    <svg class="card-art" viewBox="0 0 200 200" aria-hidden="true">
      <Picture />
    </svg>
  );
};
