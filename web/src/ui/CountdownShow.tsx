import { useEffect, useRef } from 'preact/hooks';
import type { Countdown } from '../../../shared/types.ts';
import type { Say } from '../lib/lang.ts';
import { startSparks } from './sparks.ts';
import { Tape, TapeWords } from './Tape.tsx';
import '../styles/countdown.css';

/** Seconds of fireworks after zero. */
export const CHEER_SECONDS = 24;
/** From here on the number fills the wall, and every phone. */
export const FINALE = 10;

type Props = { left: number; from: number; countdown: Countdown; party: string; t: Say };

/** The last seconds on tape: the reels wind down, then the numbers take over the wall, then the fireworks. */
export const CountdownShow = ({ left, from, countdown, party, t }: Props) => {
  // In the last days of December too, when somebody tries it out before the night.
  const year = String(new Date(countdown.at + 7 * 24 * 3_600_000).getFullYear());
  const isYear = countdown.kind === 'newyear';
  if (left <= 0) return <Cheer words={countdown.text || t(isYear ? 'countWish' : 'countGo')} tape={isYear ? year : party} />;
  if (left <= FINALE) {
    return (
      <div class="count count-last" data-tape={left % 8} role="timer">
        <b key={left}>{left}</b>
      </div>
    );
  }
  return (
    <div class="count count-run" data-tape="2" role="timer">
      <p>{isYear ? t('countNewYear', { year }) : t('countParty')}</p>
      <div class="count-deck">
        <BigReels wind={1 - (left - FINALE) / (from - FINALE)} />
        <b>{left}</b>
      </div>
    </div>
  );
};

const TEETH = [0, 60, 120, 180, 240, 300];

/** The window of a cassette as wide as the wall. The tape runs from one reel to the other as the time runs out. */
const BigReels = ({ wind }: { wind: number }) => {
  const reel = (x: number, pack: number) => (
    <g transform={`translate(${x} 60)`}>
      <circle class="pack" r={pack} fill="#7a3a2a" style={{ r: `${pack}px` }} />
      <g class="hub">
        <circle r="24" fill="var(--cream)" />
        <circle r="15" fill="var(--ink)" />
        {TEETH.map((angle) => (
          <rect key={angle} x="-2.6" y="-15.6" width="5.2" height="8" rx="1" fill="var(--cream)" transform={`rotate(${angle})`} />
        ))}
      </g>
    </g>
  );
  return (
    <svg class="spin" viewBox="0 0 400 120" aria-hidden="true">
      <rect width="400" height="120" rx="60" fill="var(--ink)" />
      {reel(66, 52 - 24 * wind)}
      {reel(334, 28 + 24 * wind)}
    </svg>
  );
};

/** Whatever the DJ wrote has to leave room for the tape under it, on a wide TV most of all. */
const sizeOf = (words: string) => (words.length <= 10 ? 'short' : words.length <= 18 ? 'middle' : words.length <= 30 ? 'long' : 'longest');

const Cheer = ({ words, tape }: { words: string; tape: string }) => {
  const [fireworks, confetti] = [useRef<HTMLCanvasElement>(null), useRef<HTMLCanvasElement>(null)];
  useEffect(() => {
    const ms = (CHEER_SECONDS - 4) * 1000;
    const stops = [fireworks.current && startSparks(fireworks.current, 'newyear', ms), confetti.current && startSparks(confetti.current, 'birthday', ms)];
    return () => stops.forEach((stop) => stop?.());
  }, []);
  return (
    <div class="count count-cheer" data-tape="1" role="status">
      <canvas ref={fireworks} aria-hidden="true" />
      <h2 dir="auto" class={sizeOf(words)}>
        {words}
      </h2>
      <Tape color={1} spin wind={0}>
        <TapeWords title={tape} artist="" />
      </Tape>
      <canvas ref={confetti} aria-hidden="true" />
    </div>
  );
};
