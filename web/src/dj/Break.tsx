import { LIMITS } from '../../../shared/types.ts';
import { useSecondsLeft } from '../lib/countdown.ts';
import { runDown } from '../lib/format.ts';
import type { Say } from '../lib/lang.ts';
import { Sheet } from '../ui/parts.tsx';

const LONG = [5, 10, 15, 30];

/** How long the DJ wants to be left alone. */
export const BreakSheet = ({ t, onPick, onClose }: { t: Say; onPick: (minutes: number) => void; onClose: () => void }) => (
  <Sheet title={t('break')} onClose={onClose} t={t}>
    <p class="hint">{t('breakText')}</p>
    <b>{t('breakLong')}</b>
    <div class="break-for">
      {LONG.map((n) => (
        <button type="button" key={n} class="btn btn-warm btn-big" onClick={() => onPick(n)}>
          {t('minutes', { n })}
        </button>
      ))}
    </div>
  </Sheet>
);

export const BreakBar = ({ backAt, skew, t, onBack }: { backAt: number; skew: number; t: Say; onBack: () => void }) => {
  const left = useSecondsLeft(backAt, skew, LIMITS.breakMin * 60, 1);
  return left === null ? null : (
    <div class="end-bar break-bar" role="timer">
      <b>{t('breakBar', { time: runDown(left) })}</b>
      <button type="button" class="btn" onClick={onBack}>
        {t('breakBack')}
      </button>
    </div>
  );
};
