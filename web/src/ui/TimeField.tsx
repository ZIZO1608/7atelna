import { useEffect, useId, useRef } from 'preact/hooks';
import type { Say } from '../lib/lang.ts';
import { usePopover } from './popover.ts';

const HEIGHT = 330;
const LEAST = 240;
const two = (n: number): string => String(n).padStart(2, '0');

/** A clock to choose from: the hours on one reel, the minutes on the other. The value is 23:59. */
export const TimeField = ({ label, value, t, onPick }: { label: string; value: string; t: Say; onPick: (time: string) => void }) => {
  const id = useId();
  const { button, panel, place, open, show, hide } = usePopover<HTMLDivElement>();
  const [hour = 0, minute = 0] = value.split(':').map(Number);
  const done = () => {
    hide();
    button.current?.focus();
  };
  return (
    <div class="field">
      <span id={`${id}-label`}>{label}</span>
      <button type="button" ref={button} class="input drop" aria-haspopup="dialog" aria-expanded={open} aria-labelledby={`${id}-label ${id}-now`} onClick={() => (open ? hide() : show({ height: HEIGHT, least: LEAST, width: 240 }))}>
        <span id={`${id}-now`} class="num" dir="ltr">
          {value}
        </span>
      </button>
      {place && (
        <div class="cal times" role="dialog" aria-label={label} ref={panel} style={place}>
          <div class="times-reels" dir="ltr">
            <Reel label={t('hour')} count={24} value={hour} first onPick={(h) => onPick(`${two(h)}:${two(minute)}`)} onDone={done} />
            <b aria-hidden="true">:</b>
            <Reel label={t('minute')} count={60} value={minute} onPick={(m) => onPick(`${two(hour)}:${two(m)}`)} onDone={done} />
          </div>
          <button type="button" class="btn btn-main" onClick={done}>
            {t('timeDone')}
          </button>
        </div>
      )}
    </div>
  );
};

type ReelProps = { label: string; count: number; value: number; first?: boolean; onPick: (n: number) => void; onDone: () => void };

const Reel = ({ label, count, value, first = false, onPick, onDone }: ReelProps) => {
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const shown = useRef(false);
  useEffect(() => {
    if (first) list.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const [box, row] = [list.current, list.current?.children[value] as HTMLElement | undefined];
    if (!box || !row) return;
    const calm = !shown.current || matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollTo({ top: row.offsetTop - (box.clientHeight - row.offsetHeight) / 2, behavior: calm ? 'instant' : 'smooth' });
    shown.current = true;
  }, [value]);
  const steps: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 };
  return (
    <ul
      ref={list}
      role="listbox"
      tabIndex={0}
      aria-label={label}
      aria-activedescendant={`${id}-${value}`}
      onKeyDown={(event) => {
        const step = steps[event.key];
        if (step === undefined && event.key !== 'Enter') return;
        event.preventDefault();
        event.stopPropagation();
        if (step === undefined) onDone();
        else onPick((value + step + count) % count);
      }}
    >
      {Array.from({ length: count }, (_, n) => (
        <li key={n} id={`${id}-${n}`} role="option" aria-selected={n === value} onClick={() => onPick(n)}>
          {two(n)}
        </li>
      ))}
    </ul>
  );
};
