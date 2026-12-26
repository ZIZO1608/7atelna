import { useEffect, useId, useState } from 'preact/hooks';
import { Icon } from './Icon.tsx';
import { usePopover } from './popover.ts';

type Option = { value: number; text: string };
type Props = { label: string; value: number; options: Option[]; onPick: (value: number) => void };

const MOST = 360;
const LEAST = 160;
const ROW = 48;

/** Our own list instead of the browser's grey one. */
export const Dropdown = ({ label, value, options, onPick }: Props) => {
  const id = useId();
  const { button, panel: list, place, open, show, hide } = usePopover<HTMLUListElement>();
  const [at, setAt] = useState(0);
  const chosen = options.findIndex((option) => option.value === value);

  const start = () => {
    setAt(Math.max(0, chosen));
    show({ height: Math.min(MOST, options.length * ROW + 12), least: LEAST });
  };
  const pick = (index: number) => {
    const option = options[index];
    hide();
    button.current?.focus();
    if (option && option.value !== value) onPick(option.value);
  };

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
    };
    // The button keeps the focus, but on the page these keys move through the songs.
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
        onClick={() => (open ? hide() : start())}
        onKeyDown={(event) => {
          if (open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
          event.preventDefault();
          event.stopPropagation();
          start();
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
