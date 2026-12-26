import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { COUNTDOWN_FROM, LIMITS, REACTIONS, TAPE_COLORS, type Card, type Countdown, type Saying, type ScreenSong, type Sponsor } from '../../../shared/types.ts';
import type { ScreenApi } from '../lib/api.ts';
import { useBattle } from '../lib/battle.ts';
import { useSecondsLeft } from '../lib/countdown.ts';
import { clock, runDown } from '../lib/format.ts';
import { useStayAwake } from '../lib/hooks.ts';
import { sayBy, type Lang, type Say } from '../lib/lang.ts';
import { remember } from '../lib/store.ts';
import { byLine, byVotes, pick, useLive } from '../lib/live.ts';
import { CardShow } from '../ui/CardShow.tsx';
import { CHEER_SECONDS, CountdownShow, FINALE } from '../ui/CountdownShow.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Address, Brand, Cover } from '../ui/parts.tsx';
import { SponsorLogo } from '../ui/SponsorLogo.tsx';
import { Qr } from '../ui/Qr.tsx';
import { SayShow } from '../ui/SayShow.tsx';
import { playBeat, playCheer, playSay, soundAwake, soundWanted, wakeSound } from '../ui/sound.ts';
import { Tape, TapeWords } from '../ui/Tape.tsx';
import { BattleWall, WINNER_SECONDS } from './BattleWall.tsx';
import '../styles/screen.css';

type Props = { api: ScreenApi; guestLink: string; language: { lang: Lang; t: Say; flip: () => void } };

const NEXT_SHOWN = 3;
const ROWS_SHOWN = 7;
const IDLE_COLOR_MS = 25_000;
const SPONSOR_MS = 9000;
const HOUR = 3600;

/** For the TV or projector: what is on, what is coming, and the QR that lets people join. */
export const ScreenApp = ({ api, guestLink, language }: Props) => {
  const { t, flip } = language;
  const { flying, launch, land } = useFlying();
  const { act, takeCard, takeSay, finish } = useActs();
  const { live } = useLive(api.connect, { react: launch, card: takeCard, say: takeSay });
  const { party, songs, skew } = live;
  const sound = useSound();
  const resting = useIdleColor();
  useStayAwake();
  const quiet = useQuietPointer();
  const countdown = party?.countdown ?? null;
  const left = useSecondsLeft(countdown?.at ?? null, skew, COUNTDOWN_FROM, -CHEER_SECONDS);
  const battle = useBattle(live.battle, skew, WINNER_SECONDS);
  useBeats(left);

  const breakLeft = useSecondsLeft(party && !party.ended ? party.backAt : null, skew, LIMITS.breakMin * 60, 1);
  const playing = pick(songs, 'playing', byLine)[0];
  const next = useMemo(() => pick(songs, 'next', byLine).slice(0, NEXT_SHOWN), [songs]);
  const wanted = useMemo(() => pick(songs, 'new', byVotes).slice(0, ROWS_SHOWN), [songs]);

  if (!party) return <main class="wall" data-tape={resting} aria-busy="true" />;

  return (
    <main class={`wall ${quiet ? 'quiet' : ''}`} data-tape={playing?.color ?? resting}>
      <header class="wall-head">
        <h1 dir="auto">{party.name}</h1>
        {countdown && <Clock countdown={countdown} skew={skew} />}
        <Brand t={t} playing={Boolean(playing)} />
      </header>

      {battle ? (
        <BattleWall key={battle.battle.id} now={battle} t={t} />
      ) : (
        <section class="wall-now" aria-label={t('nowPlaying')}>
          <div class="wall-deck">
            {breakLeft !== null && party.backAt ? (
              <Tape color={resting}>
                <TapeWords title={t('breakWall')} artist={t('breakWallText', { time: clock(party.backAt) })} />
              </Tape>
            ) : playing ? (
              <NowPlaying song={playing} t={t} />
            ) : (
              <Tape color={resting}>
                <TapeWords title={t(party.ended ? 'ended' : 'ask')} artist={t('tagline')} />
              </Tape>
            )}
          </div>
        </section>
      )}

      <aside class="wall-side">
        {!party.ended && (
          <div class="wall-qr">
            <Qr text={guestLink} label={t('scan')} />
            <div>
              <b>{t(battle?.phase === 'voting' ? 'battleScan' : 'scan')}</b>
              <span>{t('orOpen')}</span>
              <bdi dir="ltr">
                <Address link={guestLink} />
              </bdi>
            </div>
          </div>
        )}
        {!party.ended && <Rows title={t('upNext')} songs={next} t={t} />}
        {!party.ended && <Rows title={t('wanted')} songs={wanted} t={t} fill />}
        {party.sponsors.length > 0 && <Sponsors sponsors={party.sponsors} />}
      </aside>

      {/* Nobody's card is lost to the countdown: the line waits until the fireworks are over. */}
      {left === null && act?.card && <CardShow key={act.turn} card={act.card} onDone={finish} />}
      {left === null && act?.say && <SayShow key={act.turn} say={act.say} guestLink={guestLink} t={t} onDone={finish} />}
      {countdown && left !== null && <CountdownShow left={left} from={COUNTDOWN_FROM} countdown={countdown} party={party.name} t={t} />}

      <div class="wall-fly" aria-hidden="true">
        {flying.map((one) => (
          <i key={one.id} style={{ insetInlineStart: `${one.x}%`, '--drift': `${one.drift}`, '--size': one.size, animationDuration: `${one.seconds}s` }} onAnimationEnd={() => land(one.id)}>
            {REACTIONS[one.emoji]}
          </i>
        ))}
      </div>

      <div class="wall-tools">
        <button type="button" class="btn" onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}>
          <Icon name="expand" />
          {t('fullscreen')}
        </button>
        <button type="button" class="btn" aria-pressed={sound.on} onClick={sound.flip}>
          <Icon name={sound.on ? 'sound' : 'silent'} />
          {t(sound.on ? 'soundOn' : 'soundOff')}
        </button>
        <button type="button" class="btn" onClick={flip}>
          {t('otherLang')}
        </button>
      </div>
    </main>
  );
};

/** On the wall for the last hour, so the room knows it is coming. */
const Clock = ({ countdown, skew }: { countdown: Countdown; skew: number }) => {
  const left = useSecondsLeft(countdown.at, skew, HOUR, 1);
  return left === null ? null : (
    <span class="wall-clock" dir="ltr" role="timer">
      {runDown(left)}
    </span>
  );
};

/** One at a time, each for as long as the others. */
const Sponsors = ({ sponsors }: { sponsors: Sponsor[] }) => {
  const [turn, setTurn] = useState(0);
  const count = sponsors.length;
  useEffect(() => {
    if (count < 2) return;
    const timer = setInterval(() => setTurn((now) => now + 1), SPONSOR_MS);
    return () => clearInterval(timer);
  }, [count]);
  const at = turn % count;
  const sponsor = sponsors[at];
  return sponsor ? (
    <div class="wall-sponsor">
      <div key={at} class="wall-sponsor-in">
        {sponsor.logo && <SponsorLogo logo={sponsor.logo} />}
        <p dir="auto">
          <b>{sponsor.name}</b> {sponsor.line}
        </p>
      </div>
      {count > 1 && (
        <span aria-hidden="true">
          {sponsors.map((_, i) => (
            <i key={i} class={i === at ? 'on' : ''} />
          ))}
        </span>
      )}
    </div>
  ) : null;
};

const NowPlaying = ({ song, t }: { song: ScreenSong; t: Say }) => (
  <Tape
    key={song.id}
    class="wall-in"
    color={song.color}
    spin
    wind={0.3}
    foot={
      song.by || song.note ? (
        <span class="wall-by" dir="auto">
          {[song.by && sayBy(t, song.by, song.more), song.note].filter(Boolean).join(t('comma'))}
        </span>
      ) : undefined
    }
  >
    <TapeWords title={song.title} artist={song.artist} />
  </Tape>
);

/** With `fill` the list takes the room that is left. Rows that do not fit there whole are not seen at all. */
const Rows = ({ title, songs, t, fill = false }: { title: string; songs: ScreenSong[]; t: Say; fill?: boolean }) => {
  const list = useRef<HTMLUListElement>(null);
  useOvertake(list, songs.map((song) => song.id).join());
  if (songs.length === 0) return null;
  return (
    <section class={`wall-rows ${fill ? 'wall-fill' : ''}`}>
      <h2>{title}</h2>
      <ul ref={list}>
        {songs.map((song) => (
          <li key={song.id} data-key={song.id} data-tape={song.color}>
            <span class="wall-votes" aria-label={t('phones', { n: song.votes })}>
              {song.votes}
            </span>
            <Cover song={song} size={44} />
            <span class="words">
              <b dir="auto">{song.title}</b>
              <small dir="auto">{song.status === 'next' && song.by ? sayBy(t, song.by, song.more) : song.artist}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** When a song gets enough votes to pass another, it is seen passing it. */
const useOvertake = (list: { current: HTMLElement | null }, order: string): void => {
  const before = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const now = new Map<string, number>();
    const rows = [...(list.current?.children ?? [])] as HTMLElement[];
    for (const el of rows) {
      // A row without room stands out of sight in a second column, so there is nothing to see moving.
      if (el.offsetLeft !== rows[0]?.offsetLeft) continue;
      const key = el.dataset.key ?? '';
      now.set(key, el.offsetTop);
      const from = before.current.get(key);
      const motion = { duration: 600, easing: 'cubic-bezier(.3,.8,.3,1)' };
      if (from === undefined) el.animate([{ opacity: 0, transform: 'translateY(40%)' }, { opacity: 1, transform: 'none' }], motion);
      else if (from !== el.offsetTop) el.animate([{ transform: `translateY(${from - el.offsetTop}px)` }, { transform: 'none' }], motion);
    }
    before.current = now;
  }, [list, order]);
};

/** The cards' sound. A browser keeps it blocked until the first press anywhere on the page. */
const useSound = () => {
  const [wanted, setWanted] = useState(soundWanted);
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    const wake = () => void wakeSound().then(() => setAwake(soundAwake()));
    wake();
    document.addEventListener('click', wake);
    document.addEventListener('keydown', wake);
    return () => {
      document.removeEventListener('click', wake);
      document.removeEventListener('keydown', wake);
    };
  }, []);
  const on = wanted && awake;
  const flip = () => {
    remember('sound', on ? 'off' : 'on');
    setWanted(!on);
  };
  return { on, flip };
};

type Act = { turn: number; card?: Card; say?: Saying };

/** What the DJ sent to the wall, one after another. An empty card clears it. */
const useActs = () => {
  const [line, setLine] = useState<Act[]>([]);
  const turn = useRef(0);
  const takeCard = useCallback((card: Card | null) => {
    if (!card) return setLine([]);
    const next = { turn: ++turn.current, card };
    // Pressed twice, it still plays once.
    setLine((now) => (now.some((one) => one.card?.id === card.id) ? now : [...now, next]));
  }, []);
  /** The DJ's own words do not queue behind a row of cards. They only let the one that is open finish. */
  const takeSay = useCallback((say: Saying) => {
    const next = { turn: ++turn.current, say };
    setLine((now) => (now.some((one) => one.say?.kind === say.kind && one.say.text === say.text) ? now : [...now.slice(0, 1), next, ...now.slice(1)]));
  }, []);
  const finish = useCallback(() => setLine((now) => now.slice(1)), []);
  const act = line[0];
  const saying = act?.say;
  useEffect(() => void (saying && playSay()), [saying]);
  return { act, takeCard, takeSay, finish };
};

/** A knock for each of the last seconds, and a cheer at zero. A page opened during the fireworks stays quiet. */
const useBeats = (left: number | null): void => {
  const before = useRef<number | null>(null);
  useEffect(() => {
    if (left === 0 && before.current !== null) playCheer();
    else if (left !== null && left > 0 && (left <= FINALE || left % 10 === 0)) playBeat(left);
    before.current = left;
  }, [left]);
};

type Flying = { id: number; emoji: number; x: number; drift: number; size: number; seconds: number };
const PER_MESSAGE = 14;
const AT_ONCE = 70;

const useFlying = () => {
  const [flying, setFlying] = useState<Flying[]>([]);
  const launch = useCallback((counts: number[]) => {
    const fresh = counts.flatMap((count, emoji) =>
      Array.from({ length: Math.min(PER_MESSAGE, count) }, () => ({
        id: Math.random(),
        emoji,
        // Over the tape only. The QR has to stay clear for people scanning it.
        x: 1 + Math.random() * 57,
        drift: Math.random() * 12 - 6,
        size: 0.6 + Math.random() * 0.7,
        seconds: 3 + Math.random() * 2,
      })),
    );
    setFlying((now) => [...now, ...fresh].slice(-AT_ONCE));
  }, []);
  const land = useCallback((id: number) => setFlying((now) => now.filter((one) => one.id !== id)), []);
  return { flying, launch, land };
};

/** With nothing playing, the wall slowly changes tape so it never looks frozen. */
const useIdleColor = (): number => {
  const [color, setColor] = useState(2);
  useEffect(() => {
    const timer = setInterval(() => setColor((now) => (now + 3) % TAPE_COLORS), IDLE_COLOR_MS);
    return () => clearInterval(timer);
  }, []);
  return color;
};

/** Hides the pointer and the buttons once nobody has touched the mouse for a moment. */
const useQuietPointer = (): boolean => {
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    let timer = window.setTimeout(() => setQuiet(true), 4000);
    const wake = () => {
      setQuiet(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => setQuiet(true), 4000);
    };
    document.addEventListener('pointermove', wake);
    document.addEventListener('keydown', wake);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointermove', wake);
      document.removeEventListener('keydown', wake);
    };
  }, []);
  return quiet;
};
