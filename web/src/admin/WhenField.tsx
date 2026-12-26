import { LIMITS } from '../../../shared/types.ts';
import type { Say } from '../lib/lang.ts';
import { DayField } from '../ui/DayField.tsx';
import { TimeField } from '../ui/TimeField.tsx';
import { dayFromNow, fromLocalInput, toLocalInput } from './time.ts';

/** When the party ends: a day and an hour, in this computer's own time zone. */
export const WhenField = ({ value, t, onPick }: { value: number; t: Say; onPick: (at: number) => void }) => {
  const [day = '', time = ''] = toLocalInput(value).split('T');
  const set = (newDay: string, newTime: string) => onPick(fromLocalInput(`${newDay}T${newTime}`) ?? value);
  return (
    <div class="when">
      <DayField label={t('endsAt')} value={day} min={dayFromNow(0)} max={dayFromNow(LIMITS.partyDays)} t={t} onPick={(newDay) => set(newDay, time)} />
      <TimeField label={t('endsHour')} value={time} t={t} onPick={(newTime) => set(day, newTime)} />
    </div>
  );
};
