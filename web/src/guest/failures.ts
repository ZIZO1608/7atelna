import type { Party } from '../../../shared/types.ts';
import { Failure } from '../lib/api.ts';
import { clock, minutesUntil } from '../lib/format.ts';
import type { Say } from '../lib/lang.ts';

/** Says what went wrong and what to do about it. */
export const explain = (error: unknown, t: Say, party: Party | null, skew: number): string => {
  if (!(error instanceof Failure)) return t('failed');
  switch (error.code) {
    case 'cooldown':
      return t('waitTurn', { n: minutesUntil(error.retryAt ?? 0, Date.now() + skew) });
    case 'card-waiting':
      return t('cardWaiting');
    case 'battle-over':
      return t('battleOver');
    case 'closed':
      return t('closed');
    case 'break':
      return t('breakFail', { time: clock(error.retryAt ?? Date.now()) });
    case 'ended':
      return t('ended');
    case 'muted':
      return t('muted');
    case 'too-fast':
      return t('tooFast');
    case 'too-big':
      return t('tooBig', { n: party?.maxUploadMb ?? 20 });
    case 'not-audio':
      return t('notAudio');
    case 'video':
      return t('isVideo');
    case 'storage-full':
      return t('storageFull');
    default:
      return t('failed');
  }
};
