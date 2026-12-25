import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

export type Note = { id: number; text: string; tone: 'good' | 'bad' | 'plain'; action?: { label: string; run: () => void } };

/** One short message at a time, at the bottom of the page. */
export const useNote = () => {
  const [note, setNote] = useState<Note | null>(null);
  const timer = useRef(0);
  const show = useCallback((text: string, tone: Note['tone'] = 'plain', action?: Note['action']) => {
    clearTimeout(timer.current);
    setNote({ id: Date.now(), text, tone, action });
    timer.current = window.setTimeout(() => setNote(null), action ? 7000 : 4500);
  }, []);
  const hide = useCallback(() => setNote(null), []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { note, show, hide };
};

/** Redraws every so often, for countdowns. */
export const useTick = (everyMs: number): void => {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
};

/** Keeps a DJ's laptop or the big screen from going dark. Phones that cannot do this just carry on. */
export const useStayAwake = (): void => {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const ask = async () => {
      if (document.hidden || !('wakeLock' in navigator)) return;
      lock = await navigator.wakeLock.request('screen').catch(() => null);
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, []);
};

export const copyText = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Pages without HTTPS have no clipboard, for instance on the venue's own Wi-Fi.
    const box = document.createElement('textarea');
    box.value = text;
    box.style.cssText = 'position:fixed;opacity:0';
    document.body.append(box);
    box.select();
    const done = document.execCommand('copy');
    box.remove();
    return done;
  }
};
