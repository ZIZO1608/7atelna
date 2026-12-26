import type { Say } from '../lib/lang.ts';
import { Dropdown } from './Dropdown.tsx';

const WAITS = [0, 2, 5, 10, 15, 20, 30];

/** How long a guest waits between two requests. The DJ and the owner both choose it. */
export const WaitField = ({ value, t, onPick }: { value: number; t: Say; onPick: (minutes: number) => void }) => (
  <Dropdown
    label={t('waitBetween')}
    value={value}
    options={[...new Set([...WAITS, value])].sort((a, b) => a - b).map((n) => ({ value: n, text: n ? t('minutes', { n }) : t('noWait') }))}
    onPick={onPick}
  />
);
