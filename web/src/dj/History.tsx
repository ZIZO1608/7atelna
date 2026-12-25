import type { DjAction, DjSong } from '../../../shared/types.ts';
import { clock } from '../lib/format.ts';
import type { Say } from '../lib/lang.ts';

type Props = { played: DjSong[]; skipped: DjSong[]; t: Say; act: (song: DjSong, action: DjAction) => void };

/** Songs that left the list. Any of them can come back. */
export const History = ({ played, skipped, t, act }: Props) => (
  <>
    {played.length > 0 && <Group title={t('history', { n: played.length })} songs={played} t={t} act={act} />}
    {skipped.length > 0 && <Group title={t('skipped', { n: skipped.length })} songs={skipped} t={t} act={act} />}
  </>
);

const Group = ({ title, songs, t, act }: { title: string; songs: DjSong[]; t: Say; act: Props['act'] }) => (
  <details class="history">
    <summary>{title}</summary>
    <ul>
      {songs.map((song) => (
        <li key={song.id}>
          <time class="num">{clock(song.changedAt)}</time>
          <span dir="auto">{[song.title, song.artist].filter(Boolean).join(t('comma'))}</span>
          <button type="button" class="btn btn-quiet" onClick={() => act(song, 'back')}>
            {t('toList')}
          </button>
        </li>
      ))}
    </ul>
  </details>
);
