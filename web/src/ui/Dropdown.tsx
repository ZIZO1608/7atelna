import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { Icon } from './Icon.tsx';

type Option = { value: number; text: string };
type Props = { label: string; value: number; options: Option[]; onPick: (value: number) => void };
type Place = { left: number; width: number; maxHeight: number; top?: number; bottom?: number };

const GAP = 6;
const EDGE = 12;
const MOST = 360;
const ROW = 48;

/** Our own list instead of the browser's grey one. It lies over the page, so a panel that scrolls cannot cut it off. */
export const Dropdown = ({ label, value, options, onPick }: Props) => {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [at, setAt] = useState(0);
  const chosen = options.findIndex((option) => option.value === value);
  const open = place !== null;

  const show = () => {
    if (!button.current) return;
    const { left, top, bottom, width } = button.current.getBoundingClientRect();
    const [above, below] = [top - GAP - EDGE, innerHeight - bottom - GAP - EDGE];
    const up = below < Math.min(MOST, options.length * ROW + 2 * GAP) && above > below;
    setAt(Math.max(0, chosen));
    setPlace({ left, width, maxHeight: Math.min(MOST, up ? above : below), ...(up ? { bottom: innerHeight - top + GAP } : { top: bottom + GAP }) });
  };
  const hide = () => setPlace(null);
  const pick = (index: number) => {
    const option = options[index];
    hide();
    button.current?.focus();
    if (option && option.value !== value) onPick(option.value);
  };

  useEffect(() => {
    if (!open) return;
    const inside = (event: Event) => event.target instanceof Node && (list.current?.contains(event.target) || button.current?.contains(event.target));
    const away = (event: Event) => {
      if (!inside(event)) hide();
    };
    // The list stays where it was opened, so it closes when the page moves under it.
    addEventListener('pointerdown', away, true);
    addEventListener('scroll', away, true);
    addEventListener('resize', hide);
    return () => {
      removeEventListener('pointerdown', away, true);
      removeEventListener('scroll', away, true);
      removeEventListener('resize', hide);
    };
  }, [open]);

  useEffect(() => {
    if (open) list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [open, at]);

  useEffect(() => {
    if (!open) return;
    const last = options.length - 1;
    const moves: Record<string, () => void> = {
      ArrowDown: () => setAt(Math.min(last, at + 1)),
      ArrowUp: () => setAt(Math.max(0, at - 1)),
      Home: () => setAt(0),
      End: () => setAt(last),
      Enter: () => pick(at),
      ' ': () => pick(at),
      Escape: hide,
    };
    // On the window, to be ahead of the panel around it, which would close itself on Escape.
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Tab') return hide();
      const move = moves[event.key];
      if (!move) return;
      event.preventDefault();
      event.stopPropagation();
      move();
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  });

  return (
    <div class="field">
      <span id={`${id}-label`}>{label}</span>
      <button
        type="button"
        ref={button}
        class="input drop"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-labelledby={`${id}-label ${id}-now`}
        aria-activedescendant={open ? `${id}-${at}` : undefined}
        onClick={() => (open ? hide() : show())}
        onKeyDown={(event) => {
          if (open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
          event.preventDefault();
          event.stopPropagation();
          show();
        }}
      >
        <span id={`${id}-now`}>{options[chosen]?.text}</span>
      </button>
      {place && (
        <ul class="drop-list" id={`${id}-list`} role="listbox" aria-labelledby={`${id}-label`} ref={list} style={place}>
          {options.map((option, i) => (
            <li key={option.value} id={`${id}-${i}`} role="option" aria-selected={i === chosen} class={i === at ? 'at' : ''} onPointerMove={() => i !== at && setAt(i)} onClick={() => pick(i)}>
              <span>{option.text}</span>
              {i === chosen && <Icon name="check" size={20} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
