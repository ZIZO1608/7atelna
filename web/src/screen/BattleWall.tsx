import { useEffect, useRef } from 'preact/hooks';
import type { BattleSide } from '../../../shared/types.ts';
import type { BattleNow } from '../lib/battle.ts';
import type { Say } from '../lib/lang.ts';
import { playCheer, playSay } from '../ui/sound.ts';
import { startSparks } from '../ui/sparks.ts';
import { Reels, Tape, TapeWords } from '../ui/Tape.tsx';

/** How long the winner stays on the wall. */
export const WINNER_SECONDS = 16;

/** Two tapes pull at one strip. It takes the place of the song that is on, so the QR stays free for whoever wants to vote. */
export const BattleWall = ({ now, t }: { now: BattleNow; t: Say }) => {
  const { battle, left, phase, winner } = now;
  const sparks = useRef<HTMLCanvasElement>(null);
  useEffect(() => playSay(), [battle.id]);
  useEffect(() => {
    if (phase !== 'over') return;
    playCheer();
    return sparks.current ? startSparks(sparks.current, 'birthday', 8000) : undefined;
  }, [phase]);

  const [a, b] = battle.sides;
  const side = (one: BattleSide, i: 0 | 1) => (
    <div class={`battle-side ${winner === null ? '' : winner === i ? 'won' : 'lost'}`} data-tape={one.color}>
      <Tape color={one.color} spin={phase !== 'over' || winner !== 1 - i} wind={0.4}>
        <TapeWords title={one.title} artist={one.artist} />
      </Tape>
      <b class="battle-count" key={one.votes}>
        {one.votes}
      </b>
    </div>
  );
  return (
    <section class="wall-battle" aria-label={t('battle')}>
      <canvas ref={sparks} aria-hidden="true" />
      <div class="battle-head">
        <h2>{t(phase === 'counting' ? 'battleCounting' : phase === 'over' ? (winner === null ? 'battleTie' : 'battleWon') : 'battle')}</h2>
        {phase === 'voting' && (
          <span class={`battle-clock ${left <= 10 ? 'hurry' : ''}`} role="timer">
            {left}
          </span>
        )}
      </div>
      <div class="battle-sides">
        {side(a, 0)}
        {side(b, 1)}
      </div>
      {/* One more on each side, so the strip starts in the middle and the first vote does not take all of it. */}
      <div class="battle-pull" aria-hidden="true">
        <i data-tape={a.color} style={{ flexGrow: a.votes + 1 }} />
        <span class="spin">
          <Reels wind={(b.votes + 1) / (a.votes + b.votes + 2)} />
        </span>
        <i data-tape={b.color} style={{ flexGrow: b.votes + 1 }} />
      </div>
    </section>
  );
};
