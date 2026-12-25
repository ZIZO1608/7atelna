import type { ComponentChildren } from 'preact';
import '../styles/tape.css';

type ReelsProps = {
  /** 0 is a fresh tape, 1 is wound to the end. Uploads and playing songs move it. */
  wind?: number;
};

const TEETH = [0, 60, 120, 180, 240, 300];

const Hub = ({ x }: { x: number }) => (
  <g transform={`translate(${x} 32)`}>
    <g class="hub">
      <circle r="13.5" fill="var(--cream)" />
      <circle r="8.4" fill="var(--ink)" />
      {TEETH.map((angle) => (
        <rect key={angle} x="-1.5" y="-8.8" width="3" height="4.6" rx="0.6" fill="var(--cream)" transform={`rotate(${angle})`} />
      ))}
    </g>
  </g>
);

export const Reels = ({ wind = 0 }: ReelsProps) => {
  const full = 25;
  const empty = 16;
  const done = Math.min(1, Math.max(0, wind));
  // The size goes in twice: as a style it can glide, and as an attribute every browser knows it.
  const pack = (r: number) => ({ r, style: { r: `${r}px` } });
  return (
    <svg class="tape-reels" viewBox="0 0 180 64" aria-hidden="true">
      <rect width="180" height="64" rx="32" fill="var(--ink)" />
      <circle class="pack" cx="38" cy="32" {...pack(full - (full - empty) * done)} fill="#7a3a2a" />
      <circle class="pack" cx="142" cy="32" {...pack(empty + (full - empty) * done)} fill="#7a3a2a" />
      <rect x="70" y="17" width="40" height="30" rx="4" fill="var(--wine-up)" />
      <path d="M78 17v30M90 17v30M102 17v30" stroke="var(--cream)" stroke-opacity=".35" stroke-width="1.6" />
      <Hub x={38} />
      <Hub x={142} />
    </svg>
  );
};

type TapeProps = {
  color: number;
  spin?: boolean;
  wind?: number;
  class?: string;
  /** What is written on the label. */
  children: ComponentChildren;
  /** The strip under the reels, for "from" and "to". */
  foot?: ComponentChildren;
};

export const Tape = ({ color, spin = false, wind = 0, class: extra = '', children, foot }: TapeProps) => (
  <div class={`tape ${spin ? 'spin' : ''} ${extra}`} data-tape={color}>
    <i class="tape-screw" />
    <i class="tape-screw" />
    <i class="tape-screw" />
    <i class="tape-screw" />
    <div class="tape-label">
      <div class="tape-write">{children}</div>
      <div class="tape-band">
        <Reels wind={wind} />
      </div>
      {foot && <div class="tape-foot">{foot}</div>}
    </div>
    <div class="tape-lip">
      <i />
      <i />
      <i />
      <i />
    </div>
  </div>
);

/** Long titles are written smaller, as anyone does on a real label. The artist starts on the title's side. */
export const TapeWords = ({ title, artist }: { title: string; artist: string }) => (
  <div dir="auto">
    <div class={`tape-title ${title.length > 24 ? 'long' : ''}`}>{title}</div>
    {artist && (
      <div class="tape-artist">
        <bdi>{artist}</bdi>
      </div>
    )}
  </div>
);
