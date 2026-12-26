import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { dayText, daysLater, monthOf, monthText, monthsLater, sameLang, today, weekdays, type Day } from '../lib/days.ts';
import type { Say } from '../lib/lang.ts';
import { Icon } from './Icon.tsx';
import { usePopover } from './popover.ts';

type Props = {
  label: string;
  value: Day | '';
  min: Day;
  max: Day;
  t: Say;
  onPick: (day: Day) => void;
  /** Offers the nights people make parties for. */
  nights?: boolean;
};

const HEIGHT = 440;

/** A calendar in the app's own colours, the same on every phone and computer. */
export const DayField = ({ label, value, min, max, t, onPick, nights = false }: Props) => {
  const id = useId();
  const { button, panel, place, open, show, hide } = usePopover<HTMLDivElement>();
  const [at, setAt] = useState<Day>(value || today());
  const follow = useRef(false);
  const lang = sameLang();
  const within = (day: Day): Day => (day < min ? min : day > max ? max : day);
  const allowed = (day: Day) => day >= min && day <= max;

  // The keyboard moves from day to day. A press on the arrows above must not lose its place.
  useEffect(() => {
    if (open && follow.current) panel.current?.querySelector<HTMLElement>('[data-at]')?.focus({ preventScroll: true });
    follow.current = false;
  }, [open, at]);

  const move = (day: Day, focus = false) => {
    follow.current = focus;
    setAt(within(day));
  };
  const pick = (day: Day) => {
    if (!allowed(day)) return;
    hide();
    button.current?.focus();
    onPick(day);
  };
  const press = () => {
    if (open) return hide();
    move(value || today(), true);
    show({ height: HEIGHT, least: HEIGHT, width: 332 });
  };
  const forward = lang === 'ar' ? -1 : 1;
  const steps: Record<string, () => Day> = {
    ArrowRight: () => daysLater(at, forward),
    ArrowLeft: () => daysLater(at, -forward),
    ArrowDown: () => daysLater(at, 7),
    ArrowUp: () => daysLater(at, -7),
    PageDown: () => monthsLater(at, 1),
    PageUp: () => monthsLater(at, -1),
  };
  const newYear: Day = `${today().slice(0, 4)}-12-31`;
  const turn = (by: 1 | -1) => {
    const next = monthsLater(at, by);
    const none = by === 1 ? monthOf(next)[0]! > max : monthOf(next).at(-1)! < min;
    return (
      <button type="button" class={`icon-btn cal-turn ${by === forward ? 'right' : 'left'}`} aria-label={t(by === 1 ? 'monthNext' : 'monthBefore')} disabled={none} onClick={() => move(next)}>
        <Icon name="up" />
      </button>
    );
  };
  const days = monthOf(at);
  const names = weekdays(lang);
  return (
    <div class="field">
      <span id={`${id}-label`}>{label}</span>
      <button type="button" ref={button} class="input drop" aria-haspopup="dialog" aria-expanded={open} aria-labelledby={`${id}-label ${id}-now`} onClick={press}>
        <span id={`${id}-now`} class={value ? '' : 'drop-empty'}>
          {value ? dayText(value, lang) : t('dayPick')}
        </span>
      </button>
      {place && (
        <div class="cal" role="dialog" aria-label={label} ref={panel} style={place}>
          <div class="cal-head">
            {turn(-1)}
            <b aria-live="polite">{monthText(at, lang)}</b>
            {turn(1)}
          </div>
          <div class="cal-days">
            {names.map(({ short, long }) => (
              <abbr key={long} title={long}>
                {short}
              </abbr>
            ))}
            {days.map((one, i) => (
              <button
                type="button"
                key={one}
                class={one === today() ? 'today' : ''}
                style={i === 0 ? { gridColumnStart: names.findIndex(({ weekday }) => weekday === new Date(`${one}T12:00`).getDay()) + 1 } : undefined}
                data-at={one === at ? '' : undefined}
                tabIndex={one === at ? 0 : -1}
                aria-label={dayText(one, lang)}
                aria-pressed={one === value}
                aria-current={one === today() ? 'date' : undefined}
                aria-disabled={!allowed(one)}
                onClick={() => pick(one)}
                onKeyDown={(event) => {
                  const step = steps[event.key];
                  if (!step) return;
                  event.preventDefault();
                  event.stopPropagation();
                  move(step(), true);
                }}
              >
                {Number(one.slice(8))}
              </button>
            ))}
          </div>
          <div class="cal-foot">
            {allowed(today()) && (
              <button type="button" class="btn" onClick={() => pick(today())}>
                {t(nights ? 'dayTonight' : 'dayToday')}
              </button>
            )}
            {nights && allowed(newYear) && newYear !== today() && (
              <button type="button" class="btn btn-warm" onClick={() => pick(newYear)}>
                {t('dayNewYear')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
