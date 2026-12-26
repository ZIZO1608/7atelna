import { useEffect, useState } from 'preact/hooks';
import type { Me, Party, Recap, Song } from '../../../shared/types.ts';
import type { GuestApi } from '../lib/api.ts';
import { day } from '../lib/format.ts';
import type { Lang, Say } from '../lib/lang.ts';
import { drawRecapStory } from '../lib/recapStory.ts';
import { Icon } from '../ui/Icon.tsx';
import { Cover } from '../ui/parts.tsx';
import { Tape, TapeWords } from '../ui/Tape.tsx';
import { StoryView } from './StoryView.tsx';

const RETRY_MS = 5000;

type Props = { api: GuestApi; party: Party; mine: Me['mine']; lang: Lang; t: Say; site: string; onFail: () => void };

/** The night as a mixtape: its name on the label, and on the paper inside what played, side A and side B. */
export const RecapView = ({ api, party, mine, lang, t, site, onFail }: Props) => {
  const [recap, setRecap] = useState<Recap | null>(null);
  const [story, setStory] = useState(false);
  useEffect(() => {
    let timer = 0;
    const load = () => void api.recap().then(setRecap, () => (timer = window.setTimeout(load, RETRY_MS)));
    load();
    return () => clearTimeout(timer);
  }, [api]);

  if (!recap) return <p class="notice">{t('recapWait')}</p>;
  const { played, top } = recap;
  const [best] = top;
  const color = best?.color ?? 2;
  // One song alone does not need a second side.
  const half = played.length > 3 ? Math.ceil(played.length / 2) : played.length;
  const side = (name: string, songs: Song[], from: number) =>
    songs.length > 0 && (
      <section key={name}>
        <h3>{t('recapSide', { side: name })}</h3>
        <ol start={from + 1}>
          {songs.map((song, i) => (
            <li key={song.id} class={mine[song.id] ? 'mine' : ''}>
              <span class="num">{from + i + 1}</span>
              <span dir="auto">
                <b>{song.title}</b> {song.artist && <small>{song.artist}</small>}
              </span>
              {mine[song.id] && <em>{t('recapMine')}</em>}
            </li>
          ))}
        </ol>
      </section>
    );
  const [a, b] = lang === 'ar' ? ['أ', 'ب'] : ['A', 'B'];
  return (
    <>
      <section class="recap" data-tape={color}>
        <h2>{t('recapTitle')}</h2>
        <Tape color={color} spin wind={0.9}>
          <TapeWords title={party.name} artist={day(party.endsAt - 8 * 3_600_000, lang)} />
        </Tape>
        <dl>
          {(
            [
              [recap.requests, 'recapRequests'],
              [recap.votes, 'recapVotes'],
              [recap.guests, 'recapGuests'],
            ] as const
          ).map(([n, what]) => (
            <div key={what}>
              <dt>{n}</dt>
              <dd>{t(what)}</dd>
            </div>
          ))}
        </dl>
        {best && (
          <div class="recap-top">
            <Cover song={best} size={64} />
            <span class="words">
              <small>{t('recapTop')}</small>
              <b dir="auto">{best.title}</b>
              {best.artist && <span dir="auto">{best.artist}</span>}
            </span>
            <strong>{best.votes}</strong>
          </div>
        )}
        <div class="recap-paper">
          {played.length === 0 && <p>{t('recapNothing')}</p>}
          {side(a, played.slice(0, half), 0)}
          {side(b, played.slice(half), half)}
        </div>
        {best && (
          <button type="button" class="btn btn-main btn-big btn-wide" onClick={() => setStory(true)}>
            <Icon name="share" />
            {t('recapShare')}
          </button>
        )}
      </section>
      {story && (
        <StoryView draw={() => drawRecapStory({ recap, party: party.name, t, site, rtl: lang === 'ar', color })} file="hattelna-tape.png" tape={color} label={t('recapShare')} alt={`${t('recapTitle')}: ${party.name}`} t={t} onClose={() => setStory(false)} onFail={onFail} />
      )}
    </>
  );
};
