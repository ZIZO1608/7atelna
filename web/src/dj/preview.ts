import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { Preview } from '../../../shared/types.ts';
import type { DjApi } from '../lib/api.ts';

export type Playing = { song: number; state: 'loading' | 'playing' } | null;

/** One small player for the whole page. Starting a song stops the one before. */
export const usePreview = (api: DjApi, onNone: () => void) => {
  const audio = useRef<HTMLAudioElement | null>(null);
  /** Goes up with every start and stop, so an answer that comes late knows nobody is waiting for it any more. */
  const turn = useRef(0);
  const [playing, setPlaying] = useState<Playing>(null);
  const [video, setVideo] = useState<string | null>(null);
  const [page, setPage] = useState<string | null>(null);

  const stop = useCallback(() => {
    turn.current += 1;
    audio.current?.pause();
    audio.current = null;
    setPlaying(null);
  }, []);

  const start = useCallback(
    async (song: number) => {
      stop();
      const mine = turn.current;
      setPlaying({ song, state: 'loading' });
      const found: Preview | null = await api.preview(song).catch(() => null);
      if (turn.current !== mine) return;
      if (found?.kind === 'youtube') {
        setPlaying(null);
        return setVideo(found.id);
      }
      if (found?.kind === 'link') {
        setPlaying(null);
        return setPage(found.url);
      }
      if (!found) {
        setPlaying(null);
        return onNone();
      }
      const player = new Audio(found.url);
      audio.current = player;
      player.onended = stop;
      const failed = () => {
        if (audio.current !== player) return;
        stop();
        onNone();
      };
      player.onerror = failed;
      player.play().then(() => audio.current === player && setPlaying({ song, state: 'playing' }), failed);
    },
    [api, onNone, stop],
  );

  useEffect(() => stop, [stop]);
  return { playing, start, stop, video, closeVideo: () => setVideo(null), page, closePage: () => setPage(null) };
};
