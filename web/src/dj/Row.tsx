import type { DjAction, DjSong } from '../../../shared/types.ts';
import { clock, length } from '../lib/format.ts';
import { sayBy, type Say } from '../lib/lang.ts';
import { Icon } from '../ui/Icon.tsx';
import { Cover } from '../ui/parts.tsx';
import { EXAMPLE_ID } from './example.ts';
import type { Playing } from './preview.ts';

export type RowActions = {
  copy: (song: DjSong) => void;
  act: (song: DjSong, action: DjAction) => void;
  listen: (song: DjSong) => void;
  more: (song: DjSong) => void;
};

type Props = {
  song: DjSong;
  t: Say;
  on: RowActions;
  playing: Playing;
  saving: boolean;
  chosen: boolean;
  /** Where to get the uploaded file, while nobody has saved it yet and no folder does it by itself. */
  fetchUrl?: string | undefined;
  onFetched: (file: string) => void;
  /** The first row carries the names the tour looks for. */
  first?: boolean;
};

const LOW_KBPS = 160;

export const Row = ({ song, t, on, playing, saving, chosen, fetchUrl, onFetched, first = false }: Props) => {
  const sounding = playing?.song === song.id;
  const mark = (name: string) => (first ? name : undefined);
  return (
    <li class={`row ${chosen ? 'chosen' : ''}`} data-tape={song.color} data-song={song.id} data-tour={mark('row')}>
      <span class="count" title={t('phones', { n: song.votes })} aria-label={t('phones', { n: song.votes })}>
        {song.votes}
      </span>
      <button type="button" class="row-song" data-tour={fetchUrl ? mark('copy') : undefined} onClick={() => on.copy(song)} aria-label={t('copyName', { title: song.title })}>
        <Cover song={song} size={52} />
        <span class="words">
          <b dir="auto">{song.title}</b>
          <SongFacts song={song} t={t} saving={saving} />
        </span>
      </button>
      <span class="row-acts">
        {fetchUrl && song.file ? (
          <a class="btn btn-main" href={fetchUrl} download={song.file.name} onClick={() => onFetched(song.file?.id ?? '')}>
            <Icon name="download" />
            {t('getFile')}
          </a>
        ) : (
          <button type="button" class="btn btn-main" data-tour={mark('copy')} onClick={() => on.copy(song)}>
            <Icon name="copy" />
            {t('copy')}
          </button>
        )}
        <button type="button" class="btn" data-tour={mark('next')} onClick={() => on.act(song, 'next')}>
          {t('toNext')}
        </button>
        <button type="button" class="icon-btn" aria-label={`${t('listen')}: ${song.title}`} title={t('listen')} aria-pressed={sounding} onClick={() => on.listen(song)}>
          <Icon name={sounding ? 'pause' : 'ear'} />
        </button>
        <button type="button" class="icon-btn" aria-label={t('more', { title: song.title })} onClick={() => on.more(song)}>
          <Icon name="more" />
        </button>
      </span>
    </li>
  );
};

/** The small print a DJ actually uses: artist, length, tempo, who asked, and the state of the file. */
export const SongFacts = ({ song, t, saving = false }: { song: DjSong; t: Say; saving?: boolean }) => {
  const { by, more, note, file } = song;
  return (
    <>
      <span class="facts">
        {song.id === EXAMPLE_ID && <em class="tag tag-warm">{t('example')}</em>}
        {song.artist && <span dir="auto">{song.artist}</span>}
        {song.seconds && <span class="num">{length(song.seconds)}</span>}
        {song.bpm && <span class="num">{song.bpm} BPM</span>}
        {song.host && <span>{song.host}</span>}
      </span>
      <span class="facts">
        {by && <span dir="auto">{sayBy(t, by, more)}</span>}
        {note && (
          <span class="hand" dir="auto">
            {note}
          </span>
        )}
        {song.playedBefore && <em class="tag">{t('playedAt', { time: clock(song.playedBefore) })}</em>}
        {song.needsFile && <em class="tag tag-warm">{t('askedFile')}</em>}
        {file && (
          <em class={`tag ${file.savedAt ? 'tag-good' : 'tag-warm'}`}>{saving ? t('savingFile') : file.savedAt ? t('savedFile') : file.name.split('.').pop()}</em>
        )}
        {file?.kbps && !file.lossless && <em class={`tag ${file.kbps < LOW_KBPS ? 'tag-bad' : ''}`}>{t(file.kbps < LOW_KBPS ? 'lowQuality' : 'quality', { n: file.kbps })}</em>}
        {file?.lossless && <em class="tag tag-good">{t('lossless')}</em>}
      </span>
    </>
  );
};
