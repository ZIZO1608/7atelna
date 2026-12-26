import type { BattleSide } from '../../../shared/types.ts';
import type { BattleNow } from '../lib/battle.ts';
import type { Say } from '../lib/lang.ts';
import { Icon } from '../ui/Icon.tsx';

/** Two songs to press on. The colour rises in each with its share of the votes. */
export const BattleBox = ({ now, t, onVote }: { now: BattleNow; t: Say; onVote: (side: 0 | 1) => void }) => {
  const { battle, left, phase, winner } = now;
  const total = battle.sides[0].votes + battle.sides[1].votes;
  const title = phase === 'voting' ? 'battleAsk' : phase === 'counting' ? 'battleCounting' : winner === null ? 'battleTie' : 'battle';
  const side = (one: BattleSide, i: 0 | 1) => {
    const mine = battle.mine === i;
    const share = total ? Math.round((one.votes / total) * 100) : 0;
    return (
      <button
        type="button"
        class={`battle-song ${mine ? 'mine' : ''} ${winner === null ? '' : winner === i ? 'won' : 'lost'}`}
        data-tape={one.color}
        aria-pressed={mine}
        aria-label={`${one.title}, ${t('votesOf', { n: one.votes })}`}
        disabled={phase !== 'voting'}
        onClick={() => onVote(i)}
      >
        <i style={{ transform: `scaleY(${share / 100})` }} />
        <b dir="auto">{one.title}</b>
        <small dir="auto">{one.artist}</small>
        <strong>{total ? `${share}%` : t('battleVote')}</strong>
        <em>
          {winner === i ? t('battleWon') : mine ? (
            <>
              <Icon name="check" size={16} />
              {t('battleMine')}
            </>
          ) : null}
        </em>
      </button>
    );
  };
  return (
    <section class="battle" id="battle" aria-label={t('battle')}>
      <div class="battle-top">
        <h2>{t(title)}</h2>
        {phase === 'voting' && (
          <span class={left <= 10 ? 'hurry' : ''} role="timer" aria-label={t('seconds', { n: left })}>
            {left}
          </span>
        )}
      </div>
      <div class="battle-songs">
        {side(battle.sides[0], 0)}
        {side(battle.sides[1], 1)}
      </div>
    </section>
  );
};
