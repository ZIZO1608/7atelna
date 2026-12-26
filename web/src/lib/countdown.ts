import { useEffect, useState } from 'preact/hooks';

const HOUR_MS = 3_600_000;

/**
 * Whole seconds left until `at` by the server's clock, so every screen in the room changes in the same moment. Zero is
 * the moment itself, then it goes on below. Null outside the time between `from` and `until`, where nothing redraws.
 */
export const useSecondsLeft = (at: number | null, skew: number, from: number, until: number): number | null => {
  const [, tick] = useState(0);
  useEffect(() => {
    if (at === null) return;
    let timer = 0;
    const wait = () => {
      const ms = at - Date.now() - skew;
      if (Math.ceil(ms / 1000) < until) return;
      const early = ms - from * 1000;
      // A browser cannot wait for weeks in one go.
      const next = early > 0 ? Math.min(early, HOUR_MS) : ((ms % 1000) + 1000) % 1000 || 1000;
      timer = window.setTimeout(() => {
        tick((n) => n + 1);
        wait();
      }, next + 5);
    };
    wait();
    return () => clearTimeout(timer);
  }, [at, skew, from, until]);

  if (at === null) return null;
  // Adding zero turns the "minus zero" of the first second after into a plain one.
  const left = Math.ceil((at - Date.now() - skew) / 1000) + 0;
  return left > from || left < until ? null : left;
};
