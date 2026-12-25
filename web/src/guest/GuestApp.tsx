import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { REACTIONS, type AskResult, type Card, type CardWords, type Song } from '../../../shared/types.ts';
import type { GuestApi } from '../lib/api.ts';
import { clock, minutesUntil } from '../lib/format.ts';
import { useNote, useTick } from '../lib/hooks.ts';
import type { Lang, Say } from '../lib/lang.ts';
import { byLastChange, byLine, byVotes, pick, useLive } from '../lib/live.ts';
import { useTour } from '../tour/useTour.ts';
import { CardArt } from '../ui/CardArt.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Brand, Cover, NoteBar } from '../ui/parts.tsx';
import { Reels } from '../ui/Tape.tsx';
import { CardMaker, CardPreview, MyCards } from './CardMaker.tsx';
import { CardStory } from './CardStory.tsx';
import { Composer } from './Composer.tsx';
import { explain } from './failures.ts';
import { MyMoment } from './MyMoment.tsx';
import { MySongs } from './MySongs.tsx';
import { guestTours } from './tours.ts';

type Props = {
  api: GuestApi;
  language: { lang: Lang; t: Say; flip: () => void };
  tour?: boolean;
  /** The address written on story pictures. */
  site?: string;
};

/** A song that started this recently still deserves its moment when the page is opened late. */
const FRESH_MS = 90_000;
const CARD_FRESH_MS = 15_000;
const PLAYED_SHOWN = 25;

export const GuestApp = ({ api, language, tour = true, site = location.host }: Props) => {
  const { lang, t, flip } = language;
  const { live, change } = useLive(api.connect);
  const { note, show, hide } = useNote();
  const { party, songs, cards, me, up, skew } = live;
  const [moment, setMoment] = useState<number | null>(null);
  const [making, setMaking] = useState(false);
  const [watching, setWatching] = useState<CardWords | null>(null);
  const [story, setStory] = useState<CardWords | null>(null);
  const seenCards = useRef(new Set<number>());
  const seenPlaying = useRef(new Set<number>());
  useTick(20_000);

  const mine = me?.mine ?? {};
  const playing = pick(songs, 'playing', byLine)[0];
  const next = useMemo(() => pick(songs, 'next', byLine), [songs]);
  const waiting = useMemo(() => pick(songs, 'new', byVotes), [songs]);
  const played = useMemo(() => pick(songs, 'played', byLastChange).slice(0, PLAYED_SHOWN), [songs]);

  // The moment a song this guest wanted goes on: the phone buzzes and lights up, once.
  useEffect(() => {
    if (!playing || !mine[playing.id] || seenPlaying.current.has(playing.id)) return;
    seenPlaying.current.add(playing.id);
    if (Date.now() + skew - playing.changedAt > FRESH_MS) return;
    setMoment(playing.id);
    navigator.vibrate?.([120, 70, 120, 70, 260]);
  }, [playing, mine, skew]);

  // In the dark a DJ can press the wrong row and take it back. Then it was not this song's moment, and that is still to come.
  useEffect(() => {
    for (const id of seenPlaying.current) {
      const status = songs.get(id)?.status;
      if (status === 'playing' || status === 'played') continue;
      seenPlaying.current.delete(id);
      setMoment((now) => (now === id ? null : now));
    }
  }, [songs]);

  // This guest's card is opening on the big screen, so they should look up.
  useEffect(() => {
    for (const card of cards.values()) {
      if (card.status !== 'shown' || seenCards.current.has(card.changedAt)) continue;
      seenCards.current.add(card.changedAt);
      if (Date.now() + skew - card.changedAt > CARD_FRESH_MS) continue;
      show(t('cardOn'), 'good');
      navigator.vibrate?.([120, 70, 260]);
    }
  }, [cards, skew, show, t]);

  const fail = useCallback((error: unknown) => show(explain(error, t, party, skew), 'bad'), [show, t, party, skew]);

  const sent = useCallback(
    ({ song, merged, nextAskAt }: AskResult) => {
      change({ type: 'song', song });
      change({ type: 'me', edit: (now) => ({ ...now, nextAskAt, mine: { ...now.mine, [song.id]: merged ? (now.mine[song.id] ?? 'voted') : 'asked' } }) });
      show(merged ? t('merged', { n: song.votes }) : t('sent'), 'good');
    },
    [change, show, t],
  );

  /** Shows the vote at once, and puts everything back if the server says no. */
  const vote = async (song: Song, on: boolean) => {
    const before = mine[song.id];
    const mark = (as: 'asked' | 'voted' | undefined) =>
      change({
        type: 'me',
        edit: (now) => {
          const { [song.id]: _, ...rest } = now.mine;
          return { ...now, mine: as ? { ...rest, [song.id]: as } : rest };
        },
      });
    change({ type: 'song', song: { ...song, votes: Math.max(0, song.votes + (on ? 1 : -1)) } });
    mark(on ? 'voted' : undefined);
    try {
      await api.vote(song.id, on);
    } catch (error) {
      change({ type: 'song', song });
      mark(before);
      fail(error);
    }
  };

  const cardsChanged = (up: Card[], gone: number[]) => change({ type: 'message', message: { type: 'cards', up, gone } });
  const takeBackCard = (card: Card) => void api.takeBackCard(card.id).then(() => cardsChanged([], [card.id]), fail);

  useTour({ tours: tour ? guestTours : NO_TOURS, lang, lazy: true });

  if (!party) return <main class="door" aria-busy="true" />;

  const now = Date.now() + skew;
  const waitText = me && me.nextAskAt > now ? t('waitTurn', { n: minutesUntil(me.nextAskAt, now) }) : null;
  const rows = (list: Song[]) => list.map((song) => <Spine key={song.id} song={song} t={t} voted={mine[song.id]} onVote={(on) => vote(song, on)} />);

  return (
    <div class="guest">
      {!up && <div class="offline">{t('offline')}</div>}
      <header class="guest-head">
        <Brand t={t} playing={Boolean(playing)} />
        <span class="online">{t('online', { n: party.online })}</span>
        <button type="button" class="icon-btn" aria-label={t('help')} title={t('help')} data-tour-start="guest">
          <Icon name="help" />
        </button>
        <button type="button" class="lang-btn" lang={lang === 'ar' ? 'en' : 'ar'} onClick={flip}>
          {t('otherLang')}
        </button>
      </header>

      <main>
        <h1 class="guest-title">
          <bdi>{party.name}</bdi>
        </h1>

        {party.ended ? (
          <section class="notice">
            <h2>{t('ended')}</h2>
            <p>{t(played.length ? 'endedText' : 'endedEmpty')}</p>
          </section>
        ) : !party.open ? (
          <p class="notice">{t('closed')}</p>
        ) : (
          <Composer api={api} t={t} maxUploadMb={party.maxUploadMb} waitText={waitText} onSent={sent} onFail={fail} onTell={show} />
        )}

        {!party.ended && party.open && (
          <div class="card-door">
            <button type="button" data-tape="1" data-tour="card" onClick={() => (hide(), setMaking(true))}>
              <CardArt design="love" />
              <span class="words">
                <b>{t('cardSend')}</b>
                <small>{t('cardSendText')}</small>
              </span>
            </button>
          </div>
        )}

        {playing && !party.ended && <NowBand song={playing} t={t} onReact={(counts) => void api.react(counts).catch(() => undefined)} onShare={mine[playing.id] && (() => setMoment(playing.id))} />}

        {!party.ended && (
          <MySongs songs={songs} mine={mine} t={t} maxUploadMb={party.maxUploadMb} api={api} onFail={fail} onTell={show} onSent={(text) => show(text, 'good')} onShare={setMoment}
            onTakenBack={(id, nextAskAt) => change({ type: 'me', edit: (m) => ({ ...m, nextAskAt, mine: Object.fromEntries(Object.entries(m.mine).filter(([key]) => Number(key) !== id)) }) })} />
        )}

        {/* Still here after the party, for whoever wants to keep their card. */}
        <MyCards cards={cards} t={t} onWatch={setWatching} onStory={setStory} onTakeBack={takeBackCard} />

        {!party.ended && next.length > 0 && (
          <section class="rack">
            <h2>{t('upNext')}</h2>
            <ul>{rows(next)}</ul>
          </section>
        )}

        {!party.ended && (
          <section class="rack">
            <h2 data-tour="tonight">{t('tonight')}</h2>
            {waiting.length ? <ul>{rows(waiting)}</ul> : <p class="hint">{t('noRequests')}</p>}
          </section>
        )}

        {played.length > 0 && (
          <section class="rack">
            <h2>{t('played')}</h2>
            <ul class="played">
              {played.map((song) => (
                <li key={song.id}>
                  <time>{clock(song.changedAt)}</time>
                  <span dir="auto">{[song.title, song.artist].filter(Boolean).join(t('comma'))}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {party.sponsor && (
          <a class="sponsor" href={party.sponsor.url || undefined} target="_blank" rel="noopener noreferrer sponsored">
            <b dir="auto">{party.sponsor.name}</b>
            {party.sponsor.line && <span dir="auto">{party.sponsor.line}</span>}
          </a>
        )}
      </main>
      <footer class="guest-foot">{t('tagline')}</footer>

      {making && (
        <CardMaker
          api={api}
          t={t}
          onFail={fail}
          onClose={() => setMaking(false)}
          onSent={(card) => {
            // The live line may already have told us more than this answer knows.
            if (!cards.has(card.id)) cardsChanged([card], []);
            show(t('cardSent'), 'good');
          }}
        />
      )}
      {watching && <CardPreview card={watching} t={t} onClose={() => setWatching(null)} />}
      {story && <CardStory card={story} party={party.name} site={site} t={t} onClose={() => setStory(null)} onFail={() => show(t('failed'), 'bad')} />}
      <NoteBar note={note} onClose={hide} t={t} />
      {moment !== null && songs.get(moment) && <MyMoment song={songs.get(moment) as Song} party={party} t={t} lang={lang} site={site} onClose={() => setMoment(null)} onTell={show} />}
    </div>
  );
};

const NO_TOURS: typeof guestTours = [];

type SpineProps = { song: Song; t: Say; voted: 'asked' | 'voted' | undefined; onVote: (on: boolean) => void };

/** One request: the tape's spine, with the vote button in the tape's colour. */
const Spine = ({ song, t, voted, onVote }: SpineProps) => (
  <li class="spine" data-tape={song.color}>
    <Cover song={song} size={52} />
    <span class="words">
      <b dir="auto">{song.title}</b>
      {song.artist && <small dir="auto">{song.artist}</small>}
    </span>
    <button
      type="button"
      class={`vote ${voted ? 'on' : ''}`}
      aria-pressed={Boolean(voted)}
      aria-label={`${t(voted ? 'unvote' : 'vote')}: ${song.title}, ${song.votes}`}
      disabled={voted === 'asked'}
      onClick={() => onVote(!voted)}
    >
      <Icon name={voted ? 'check' : 'up'} size={18} />
      <span>{song.votes}</span>
    </button>
  </li>
);

const SEND_EVERY_MS = 500;

/** What is on right now, with emoji that fly on the big screen. */
const NowBand = ({ song, t, onReact, onShare }: { song: Song; t: Say; onReact: (counts: number[]) => void; onShare?: (() => void) | undefined }) => {
  const taps = useRef(REACTIONS.map(() => 0));
  const timer = useRef(0);
  const [flying, setFlying] = useState<{ id: number; emoji: number; drift: number }[]>([]);

  const tap = (emoji: number) => {
    taps.current[emoji] = (taps.current[emoji] ?? 0) + 1;
    const id = Math.random();
    setFlying((all) => [...all.slice(-14), { id, emoji, drift: Math.round(Math.random() * 40 - 20) }]);
    setTimeout(() => setFlying((all) => all.filter((one) => one.id !== id)), 1100);
    if (timer.current) return;
    // Quick taps travel together.
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      onReact(taps.current);
      taps.current = REACTIONS.map(() => 0);
    }, SEND_EVERY_MS);
  };

  return (
    <section class="now spin" data-tape={song.color} aria-label={t('nowPlaying')}>
      <div class="now-song">
        <Reels wind={0.5} />
        <span class="words">
          <small>{t('nowPlaying')}</small>
          <b dir="auto">{song.title}</b>
          {song.artist && <span dir="auto">{song.artist}</span>}
        </span>
        {onShare && (
          <button type="button" class="icon-btn" aria-label={t('share')} title={t('share')} onClick={onShare}>
            <Icon name="share" />
          </button>
        )}
      </div>
      <div class="now-react" data-tour="react">
        {REACTIONS.map((emoji, i) => (
          <button type="button" key={emoji} aria-label={t('react', { emoji })} onClick={() => tap(i)}>
            <span aria-hidden="true">{emoji}</span>
            {flying.filter((one) => one.emoji === i).map((one) => (
              <i key={one.id} style={{ '--drift': `${one.drift}px` }} aria-hidden="true">
                {emoji}
              </i>
            ))}
          </button>
        ))}
      </div>
    </section>
  );
};
