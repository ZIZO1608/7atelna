import { useEffect, useRef, useState } from 'preact/hooks';

type Place = { left: number; width: number; maxHeight: number; top?: number; bottom?: number };
/** `least`: with less room than this next to its button, it goes to the middle of the page instead. */
type Size = { height: number; least: number; width?: number };

const GAP = 6;
const EDGE = 12;

/** Something that opens at a button. It lies over the page, so a panel that scrolls cannot cut it off. */
export const usePopover = <Panel extends HTMLElement>() => {
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<Panel>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const open = place !== null;

  const hide = () => setPlace(null);
  const show = ({ height, least, width: wanted }: Size) => {
    if (!button.current) return;
    const at = button.current.getBoundingClientRect();
    const width = Math.min(wanted ?? at.width, innerWidth - 2 * EDGE);
    const start = document.documentElement.dir === 'rtl' ? at.right - width : at.left;
    const left = Math.max(EDGE, Math.min(start, innerWidth - EDGE - width));
    const [above, below] = [at.top - GAP - EDGE, innerHeight - at.bottom - GAP - EDGE];
    const up = below < height && above > below;
    const room = up ? above : below;
    if (room < least) {
      const maxHeight = Math.min(height, innerHeight - 2 * EDGE);
      setPlace({ left: (innerWidth - width) / 2, width, maxHeight, top: (innerHeight - maxHeight) / 2 });
    } else setPlace({ left, width, maxHeight: Math.min(height, room), ...(up ? { bottom: innerHeight - at.top + GAP } : { top: at.bottom + GAP }) });
  };

  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      const inside = event.target instanceof Node && (panel.current?.contains(event.target) || button.current?.contains(event.target));
      if (!inside) hide();
    };
    // On the window, to be ahead of the panel around it, which would close itself on Escape.
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      hide();
      button.current?.focus();
    };
    // It stays where it was opened, so it closes when the page moves under it.
    addEventListener('pointerdown', away, true);
    addEventListener('scroll', away, true);
    addEventListener('focusin', away);
    addEventListener('resize', hide);
    addEventListener('keydown', key, true);
    return () => {
      removeEventListener('pointerdown', away, true);
      removeEventListener('scroll', away, true);
      removeEventListener('focusin', away);
      removeEventListener('resize', hide);
      removeEventListener('keydown', key, true);
    };
  }, [open]);

  return { button, panel, place, open, show, hide };
};
