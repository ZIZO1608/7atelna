import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { DjSong } from '../../../shared/types.ts';

const LINGER_MS = 1500;
/** A mouse that has not moved for this long was put down. The DJ's hands are on the controller. */
const RESTING_MS = 15_000;

/**
 * Votes reorder the list all the time. While the DJ's pointer or finger is on it, rows stay where they are,
 * so a press never lands on a song that just moved there. New requests join at the end until it is let go.
 */
export const useSteadyOrder = (sorted: DjSong[]) => {
  const [held, setHeld] = useState(false);
  const places = useRef(new Map<number, number>());
  const timer = useRef(0);

  const holdFor = useCallback((ms: number) => {
    clearTimeout(timer.current);
    setHeld(true);
    timer.current = window.setTimeout(() => setHeld(false), ms);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const hands = useMemo(() => {
    // After a tap, browsers act out a mouse that comes and never leaves. So fingers are followed by their own
    // events, and only a real mouse or pen by these.
    const mouse = (ms: number) => (event: PointerEvent) => {
      if (event.pointerType !== 'touch') holdFor(ms);
    };
    const finger = (ms: number) => () => holdFor(ms);
    return {
      onPointerEnter: mouse(RESTING_MS),
      onPointerMove: mouse(RESTING_MS),
      onPointerLeave: mouse(LINGER_MS),
      onTouchStart: finger(RESTING_MS),
      onTouchEnd: finger(LINGER_MS),
      onTouchCancel: finger(LINGER_MS),
    };
  }, [holdFor]);

  const place = (song: DjSong): number => places.current.get(song.id) ?? Number.POSITIVE_INFINITY;
  const list = held ? [...sorted].sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b))) : sorted;
  useEffect(() => {
    places.current = new Map(list.map((song, i) => [song.id, i]));
  });
  return { list, hands };
};
