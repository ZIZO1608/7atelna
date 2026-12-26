import { useRef, useState } from 'preact/hooks';
import type { Me, Song } from '../../../shared/types.ts';
import type { GuestApi } from '../lib/api.ts';
import { clock } from '../lib/format.ts';
import type { Say } from '../lib/lang.ts';
import { byNewest } from '../lib/live.ts';
import { Icon } from '../ui/Icon.tsx';
import { Cover } from '../ui/parts.tsx';

type Props = {
  songs: ReadonlyMap<number, Song>;
  mine: Me['mine'];
  t: Say;
  maxUploadMb: number;
  api: GuestApi;
  onFail: (error: unknown) => void;
  onTell: (text: string) => void;
  onSent: (text: string) => void;
  onTakenBack: (song: number, nextAskAt: number) => void;
  onShare: (song: number) => void;
};

const SHOWN = 6;

const statusOf = (song: Song, t: Say): string => {
  if (song.needsFile) return t('mineNeedsFile');
  switch (song.status) {
    case 'new':
      return t('mineNew');
    case 'next':
      return t('mineNext');
    case 'playing':
      return t('minePlaying');
    case 'played':
      return t('minePlayed', { time: clock(song.changedAt) });
    case 'skipped':
      return t('mineSkipped');
  }
};

/** What this guest asked for and where each one stands. Songs they only voted for appear when the DJ needs the file. */
export const MySongs = ({ songs, mine, ...rest }: Props) => {
  const list = [...songs.values()].filter((song) => mine[song.id] === 'asked' || (mine[song.id] && song.needsFile)).sort(byNewest).slice(0, SHOWN);
  if (list.length === 0) return null;
  return (
    <section class="rack">
      <h2>{rest.t('mine')}</h2>
      <ul>
        {list.map((song) => (
          <MySong key={song.id} song={song} asked={mine[song.id] === 'asked'} {...rest} />
        ))}
      </ul>
    </section>
  );
};

type RowProps = Omit<Props, 'songs' | 'mine'> & { song: Song; asked: boolean };

const MySong = ({ song, asked, t, maxUploadMb, api, onFail, onTell, onSent, onTakenBack, onShare }: RowProps) => {
  const [share, setShare] = useState<number | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const stop = useRef<AbortController | null>(null);

  const sendFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > maxUploadMb * 1_000_000) return onTell(t('tooBig', { n: maxUploadMb }));
    setShare(0);
    const { signal } = (stop.current = new AbortController());
    try {
      await api.sendFile({ file, song: song.id }, setShare, signal);
      onSent(t('sent'));
    } catch (error) {
      if (!signal.aborted) onFail(error);
    } finally {
      setShare(null);
    }
  };

  const takeBack = async () => {
    try {
      const { nextAskAt } = await api.takeBack(song.id);
      onTakenBack(song.id, nextAskAt);
    } catch (error) {
      onFail(error);
    }
  };

  return (
    <li class={`spine mine-${song.status} ${song.needsFile ? 'wants-file' : ''}`} data-tape={song.color}>
      <Cover song={song} size={52} spin={song.status === 'playing'} />
      <span class="words">
        <b dir="auto">{song.title}</b>
        <small>{statusOf(song, t)}</small>
      </span>
      <span class="mine-acts">
        {song.needsFile && (
          <>
            <button type="button" class="btn btn-warm" disabled={share !== null} onClick={() => picker.current?.click()}>
              {share === null ? t('sendFile') : share < 1 ? `${Math.round(share * 100)}%` : '…'}
            </button>
            <input
              ref={picker}
              class="sr"
              type="file"
              tabIndex={-1}
              aria-label={t('sendFile')}
              accept="audio/*,.mp3,.m4a,.aac,.wav,.flac,.aif,.aiff,.ogg,.opus"
              onChange={(e) => {
                void sendFile(e.currentTarget.files?.[0]);
                // A browser says nothing when the same file is chosen twice in a row, and after a failure it often is.
                e.currentTarget.value = '';
              }}
            />
          </>
        )}
        {share !== null ? (
          <button type="button" class="icon-btn" aria-label={t('stopSending')} title={t('stopSending')} onClick={() => stop.current?.abort()}>
            <Icon name="close" />
          </button>
        ) : (
          asked &&
          song.status === 'new' && (
            <button type="button" class="icon-btn" aria-label={`${t('takeBack')}: ${song.title}`} title={t('takeBack')} onClick={takeBack}>
              <Icon name="close" />
            </button>
          )
        )}
        {(song.status === 'playing' || song.status === 'played') && (
          <button type="button" class="icon-btn" aria-label={`${t('share')}: ${song.title}`} title={t('share')} onClick={() => onShare(song.id)}>
            <Icon name="share" />
          </button>
        )}
      </span>
    </li>
  );
};
