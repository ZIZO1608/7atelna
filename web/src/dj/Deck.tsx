import { useEffect, useState } from 'preact/hooks';
import { REACTIONS, type DjSong } from '../../../shared/types.ts';
import type { Say } from '../lib/lang.ts';
import { Icon } from '../ui/Icon.tsx';
import { Tape, TapeWords } from '../ui/Tape.tsx';
import { EXAMPLE_ID } from './example.ts';
import { SongFacts, type RowActions } from './Row.tsx';

type Props = { playing: DjSong | undefined; next: DjSong[]; hype: number[]; t: Say; on: RowActions; saving: string | null; chosen: number | null };

/** What is on, and what comes after it. */
export const Deck = ({ playing, next, hype, t, on, saving, chosen }: Props) => (
  <aside class="deck" data-tour="deck">
    <section class="deck-now" data-tape={playing?.color}>
      <h2>{t('nowPlaying')}</h2>
      {playing ? <Now song={playing} hype={hype} t={t} on={on} /> : <p class="hint">{t('deckEmptyText')}</p>}
    </section>
    <section class={`deck-next ${next.length ? '' : 'empty'}`}>
      <h2>{t('upNext')}</h2>
      {next.length === 0 && <p class="hint">{t('nextEmpty')}</p>}
      <ol>
        {next.map((song) => (
          <li key={song.id} class={`queued ${chosen === song.id ? 'chosen' : ''}`} data-tape={song.color} data-song={song.id}>
            <button type="button" class="row-song" onClick={() => on.copy(song)} aria-label={t('copyName', { title: song.title })}>
              <span class="words">
                <b dir="auto">{song.title}</b>
                <SongFacts song={song} t={t} saving={saving === song.file?.id} />
              </span>
            </button>
            <button type="button" class="btn btn-main" onClick={() => on.act(song, 'play')}>
              <Icon name="play" size={18} />
              {t('markPlaying')}
            </button>
            <button type="button" class="icon-btn" aria-label={t('more', { title: song.title })} onClick={() => on.more(song)}>
              <Icon name="more" />
            </button>
          </li>
        ))}
      </ol>
    </section>
  </aside>
);

const Now = ({ song, hype, t, on }: { song: DjSong; hype: number[]; t: Say; on: RowActions }) => {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(timer);
  }, []);
  // The tape winds along with the song's own length, as a rough guide.
  const wind = song.seconds && song.id !== EXAMPLE_ID ? (Date.now() - song.changedAt) / (song.seconds * 1000) : 0.4;
  // The same words as on the big screen, so the DJ knows what the room is reading.
  const { by, note } = song;
  return (
    <>
      <Tape
        color={song.color}
        spin
        wind={wind}
        foot={
          by || note ? (
            <span class="hand" dir="auto">
              {[by && t('by', { name: by }), note].filter(Boolean).join(t('comma'))}
            </span>
          ) : undefined
        }
      >
        <TapeWords title={song.title} artist={song.artist} />
      </Tape>
      {/* On a phone one line takes the place of the cassette, so the requests stay in sight. */}
      <p class="deck-line">
        <b dir="auto">{song.title}</b>
        <small dir="auto">{[song.artist, by && t('by', { name: by }), note].filter(Boolean).join(t('comma'))}</small>
      </p>
      <div class="deck-acts">
        <button type="button" class="btn" onClick={() => on.act(song, 'done')}>
          <Icon name="check" />
          {t('markDone')}
        </button>
        <button type="button" class="icon-btn" aria-label={t('more', { title: song.title })} onClick={() => on.more(song)}>
          <Icon name="more" />
        </button>
        <span class="hype">
          {REACTIONS.map((emoji, i) =>
            hype[i] ? (
              <span key={emoji}>
                {emoji} <b>{hype[i]}</b>
              </span>
            ) : null,
          )}
        </span>
      </div>
    </>
  );
};
