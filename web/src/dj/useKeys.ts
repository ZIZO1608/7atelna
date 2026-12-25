import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { DjSong } from '../../../shared/types.ts';
import type { RowActions } from './Row.tsx';

type Options = { waiting: DjSong[]; next: DjSong[]; on: RowActions; undo: () => void };

/** The song the keys act on, and its place, so that the one behind it can take over. */
type Chosen = { id: number; list: 'waiting' | 'next'; at: number };

/** The keyboard, for DJs who never touch the mouse. Shows which request the keys act on. */
export const useKeys = ({ waiting, next, on, undo }: Options): number | null => {
  const [chosen, setChosen] = useState<Chosen | null>(null);
  /** The song a key sent on its way last. */
  const sent = useRef<number | null>(null);
  const now = useRef({ waiting, next, on, undo, chosen });
  now.current = { waiting, next, on, undo, chosen };

  // When a key sends the chosen song away, the one that takes its place is chosen: N, N, N lines up three. When a song
  // leaves by itself nothing is chosen, or the next key would land on a song the DJ never looked at.
  useLayoutEffect(() => {
    if (!chosen) return;
    const list = chosen.list === 'next' ? next : waiting;
    const at = list.findIndex((song) => song.id === chosen.id);
    if (at === chosen.at) return;
    if (at >= 0) return setChosen({ ...chosen, at });
    const to = Math.min(chosen.at, list.length - 1);
    const behind = sent.current === chosen.id ? list[to] : undefined;
    setChosen(behind ? { ...chosen, id: behind.id, at: to } : null);
  }, [waiting, next, chosen]);

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const state = now.current;
      const target = event.target as HTMLElement;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && (target as HTMLInputElement).type !== 'checkbox';
      // Whatever panel is open, the list behind it must not move.
      const covered = document.querySelector('[aria-modal="true"]') !== null;
      if (covered || typing || event.ctrlKey || event.metaKey || event.altKey || window.SiteTour?.state?.running) return;

      const all = [...state.waiting, ...state.next];
      const at = all.findIndex((song) => song.id === state.chosen?.id);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const to = event.key === 'ArrowDown' ? Math.min(all.length - 1, at + 1) : Math.max(0, at - 1);
        const song = all[to];
        if (!song) return;
        const inNext = to >= state.waiting.length;
        setChosen({ id: song.id, list: inNext ? 'next' : 'waiting', at: inNext ? to - state.waiting.length : to });
        document.querySelector(`[data-song="${song.id}"]`)?.scrollIntoView({ block: 'nearest' });
        return;
      }
      // A key held down too long counts once.
      if (event.repeat) return;
      if (event.code === 'KeyZ') return state.undo();
      const song = all[at];
      if (!song) return;
      const send = (action: 'next' | 'play' | 'skip') => {
        sent.current = song.id;
        state.on.act(song, action);
      };
      // event.code is the key's place, so the shortcuts also work with an Arabic keyboard.
      if (event.code === 'KeyC') state.on.copy(song);
      if (event.code === 'KeyN') send('next');
      if (event.code === 'KeyP') send('play');
      if (event.code === 'KeyL') state.on.listen(song);
      if (event.code === 'KeyX') send('skip');
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  }, []);
  return chosen?.id ?? null;
};
