import { useCallback, useRef } from 'preact/hooks';

const AGAIN_MS = 600;
const SAME_SPOT_PX = 24;

type Press = { at: number; x: number; y: number; on: Element | null };

/**
 * Swallows the second half of a double click when something else has moved under the mouse in between. "Next" takes a
 * song off the list and the one below moves up, so a double click would line up a song the DJ never looked at.
 */
export const useOnePress = () => {
  const last = useRef<Press | null>(null);
  return useCallback((event: MouseEvent) => {
    // Presses from the keyboard have no place on the page, and stay on their own button.
    if (event.detail === 0) return;
    const before = last.current;
    const on = (event.target as Element).closest('button, a, summary');
    const again = before && event.timeStamp - before.at < AGAIN_MS && Math.hypot(event.clientX - before.x, event.clientY - before.y) < SAME_SPOT_PX;
    if (again && on !== before.on) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    last.current = { at: event.timeStamp, x: event.clientX, y: event.clientY, on };
  }, []);
};
