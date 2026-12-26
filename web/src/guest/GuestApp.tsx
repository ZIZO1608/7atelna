import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { LIMITS, REACTIONS, type AskResult, type Card, type CardWords, type Countdown, type Song } from '../../../shared/types.ts';
import type { GuestApi } from '../lib/api.ts';
import { useBattle } from '../lib/battle.ts';
import { useSecondsLeft } from '../lib/countdown.ts';
import { clock, minutesUntil, runDown } from '../lib/format.ts';
import { useNote, useTick } from '../lib/hooks.ts';
import type { Lang, Say } from '../lib/lang.ts';
import { byLastChange, byLine, byVotes, pick, useLive } from '../lib/live.ts';
import { usePhoneApp } from '../lib/phoneApp.ts';
import { useTour } from '../tour/useTour.ts';
import { CardArt } from '../ui/CardArt.tsx';
import { CountdownShow, FINALE } from '../ui/CountdownShow.tsx';
import { SponsorLogo } from '../ui/SponsorLogo.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Brand, Cover, NoteBar } from '../ui/parts.tsx';
import { AppDoor, InstallSheet } from './AppDoor.tsx';
import { BattleBox } from './BattleBox.tsx';
import { CardMaker, CardPreview, MyCards } from './CardMaker.tsx';
import { CardStory } from './CardStory.tsx';
import { Composer } from './Composer.tsx';
import { explain } from './failures.ts';
import { MyMoment } from './MyMoment.tsx';
import { MySongs } from './MySongs.tsx';
import { RecapView } from './RecapView.tsx';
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
/** How long a phone goes on showing who won. */
const WINNER_SECONDS = 30;
/** The phones hear of the countdown this long before, so that they are still open when it comes. */
const COUNT_SOON = 10 * 60;
const CHEER_SECONDS = 14;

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
  const [installing, setInstalling] = useState(false);
  const battle = useBattle(live.battle, skew, WINNER_SECONDS);
  const breakLeft = useSecondsLeft(party?.backAt ?? null, skew, LIMITS.breakMin * 60, 1);
  const app = usePhoneApp(api, lang, Boolean(party && !party.ended));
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

  // Down in the list nobody would see the battle begin.
  const battleId = battle?.phase === 'voting' ? battle.battle.id : null;
  useEffect(() => {
    if (battleId === null) return;
    navigator.vibrate?.([120, 70, 120]);
    if (scrollY > 200) show(t('battleOn'), 'good', { label: t('battleVote'), run: () => document.getElementById('battle')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) });
  }, [battleId]);

  const fail = useCallback((error: unknown) => show(explain(error, t, party, skew), 'bad'), [show, t, party, skew]);

  const sent = useCallback(
    ({ song, merged, nextAskAt }: AskResult) => {
      change({ type: 'song', song });
      change({ type: 'me', edit: (now) => ({ ...now, nextAskAt, mine: { ...now.mine, [song.id]: merged ? (now.mine[song.id] ?? 'voted') : 'asked' } }) });
      const words = merged ? t('merged', { n: song.votes }) : t('sent');
      // The best moment to offer it: right now this guest is waiting for something.
      if (!merged && (app.push === 'off' || app.push === 'app-first')) show(t('sentNotify'), 'good', { label: t('notifyMe'), run: () => flipPush.current() });
      else show(words, 'good');
    },
    [change, show, t, app.push],
  );

  const flipPush = useRef(() => {});
  flipPush.current = () => {
    if (app.push === 'app-first') return setInstalling(true);
    if (app.push === 'on') return void app.turnOff().then(() => show(t('notifyStopped')), fail);
    void app.turnOn().then((now) => {
      if (now === 'on') show(t('notifyOn'), 'good');
      if (now === 'blocked') show(t('notifyBlocked'), 'bad');
      if (now === 'failed') show(t('notifyFailed'), 'bad');
    });
  };
  const install = () => void app.install().then((asked) => !asked && setInstalling(true), () => setInstalling(true));

  const voteBattle = async (side: 0 | 1) => {
    const before = live.battle?.mine ?? null;
    if (!live.battle || before === side) return;
    change({ type: 'side', side });
    try {
      await api.battle(live.battle.id, side);
    } catch (error) {
      change({ type: 'side', side: before });
      fail(error);
    }
  };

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

        {!party.ended && party.countdown && <CountStrip countdown={party.countdown} skew={skew} t={t} />}
        {!party.ended && battle && <BattleBox now={battle} t={t} onVote={(side) => void voteBattle(side)} />}

        {party.ended && party.recap ? (
          <RecapView api={api} party={party} mine={mine} lang={lang} t={t} site={site} onFail={() => show(t('failed'), 'bad')} />
        ) : party.ended ? (
          <section class="notice">
            <h2>{t('ended')}</h2>
            <p>{t(played.length ? 'endedText' : 'endedEmpty')}</p>
          </section>
        ) : !party.open ? (
          <p class="notice">{t('closed')}</p>
        ) : breakLeft !== null ? (
          <section class="notice">
            <h2>{t('breakGuests')}</h2>
            <p role="timer">{t('breakGuestsText', { time: runDown(breakLeft) })}</p>
          </section>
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

        {!party.ended && <AppDoor canInstall={app.canInstall} push={app.push} t={t} onInstall={install} onPush={() => flipPush.current()} />}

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

        {played.length > 0 && !(party.ended && party.recap) && (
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

        {party.sponsors.map(({ name, line, url, logo }, i) => (
          <a key={i} class="sponsor" href={url || undefined} target="_blank" rel="noopener noreferrer sponsored">
            {logo && <SponsorLogo logo={logo} />}
            <span class="words">
              <b dir="auto">{name}</b>
              {line && <small dir="auto">{line}</small>}
            </span>
            {url && <Icon name={/(^|\.)instagram\.com$/.test(new URL(url).hostname) ? 'instagram' : 'out'} />}
          </a>
        ))}

        {/* The icon on the home screen still opens this party when the next one begins. */}
        {party.ended && (
          <p class="other-party">
            <a class="btn" href="/">
              {t('otherParty')}
            </a>
          </p>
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
      {installing && <InstallSheet t={t} onClose={() => setInstalling(false)} />}
      {party.countdown && <Finale key={party.countdown.at} countdown={party.countdown} skew={skew} party={party.name} t={t} />}
      <NoteBar note={note} onClose={hide} t={t} />
      {moment !== null && songs.get(moment) && <MyMoment song={songs.get(moment) as Song} party={party} t={t} lang={lang} site={site} onClose={() => setMoment(null)} onTell={show} />}
    </div>
  );
};

/** One line above everything: come back in seven minutes. */
const CountStrip = ({ countdown, skew, t }: { countdown: Countdown; skew: number; t: Say }) => {
  const left = useSecondsLeft(countdown.at, skew, COUNT_SOON, 1);
  return left === null ? null : (
    <p class="count-strip" role="timer">
      {t('countSoon', { time: runDown(left) })}
    </p>
  );
};

/** The last ten seconds and the fireworks, on every phone in the room at once. Closed once, it stays closed. */
const Finale = ({ countdown, skew, party, t }: { countdown: Countdown; skew: number; party: string; t: Say }) => {
  const [closed, setClosed] = useState(false);
  const left = useSecondsLeft(countdown.at, skew, FINALE, -CHEER_SECONDS);
  const on = left !== null && !closed;
  useEffect(() => {
    // An open keyboard would hide half of it.
    if (on) (document.activeElement as HTMLElement | null)?.blur?.();
  }, [on]);
  useEffect(() => {
    if (on && left >= 0) navigator.vibrate?.(left === 0 ? [200, 80, 200, 80, 400] : 60);
  }, [on, left]);
  if (!on) return null;
  return (
    <>
      <CountdownShow left={left} from={FINALE} countdown={countdown} party={party} t={t} />
      <button type="button" class="icon-btn count-close" aria-label={t('close')} onClick={() => setClosed(true)}>
        <Icon name="close" />
      </button>
    </>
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
        <Cover song={song} size={64} spin />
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
