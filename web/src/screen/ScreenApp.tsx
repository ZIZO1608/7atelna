import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { REACTIONS, TAPE_COLORS, type Card, type ScreenSong } from '../../../shared/types.ts';
import type { ScreenApi } from '../lib/api.ts';
import { useStayAwake } from '../lib/hooks.ts';
import { sayBy, type Lang, type Say } from '../lib/lang.ts';
import { remember } from '../lib/store.ts';
import { byLine, byVotes, pick, useLive } from '../lib/live.ts';
import { CardShow } from '../ui/CardShow.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Address, Brand, Cover } from '../ui/parts.tsx';
import { Qr } from '../ui/Qr.tsx';
import { soundAwake, soundWanted, wakeSound } from '../ui/sound.ts';
import { Tape, TapeWords } from '../ui/Tape.tsx';
import '../styles/screen.css';

type Props = { api: ScreenApi; guestLink: string; language: { lang: Lang; t: Say; flip: () => void } };

const NEXT_SHOWN = 3;
const ROWS_SHOWN = 7;
const IDLE_COLOR_MS = 25_000;

/** For the TV or projector: what is on, what is coming, and the QR that lets people join. */
export const ScreenApp = ({ api, guestLink, language }: Props) => {
  const { t, flip } = language;
  const { flying, launch, land } = useFlying();
  const { card, take, finish } = useCards();
  const { live } = useLive(api.connect, launch, take);
  const { party, songs } = live;
  const sound = useSound();
  const resting = useIdleColor();
  useStayAwake();
  const quiet = useQuietPointer();

  const playing = pick(songs, 'playing', byLine)[0];
  const next = useMemo(() => pick(songs, 'next', byLine).slice(0, NEXT_SHOWN), [songs]);
  const wanted = useMemo(() => pick(songs, 'new', byVotes).slice(0, ROWS_SHOWN), [songs]);

  if (!party) return <main class="wall" data-tape={resting} aria-busy="true" />;

  return (
    <main class={`wall ${quiet ? 'quiet' : ''}`} data-tape={playing?.color ?? resting}>
      <header class="wall-head">
        <h1 dir="auto">{party.name}</h1>
        <Brand t={t} playing={Boolean(playing)} />
      </header>

      <section class="wall-now" aria-label={t('nowPlaying')}>
        <div class="wall-deck">
          {playing ? (
            <NowPlaying song={playing} t={t} />
          ) : (
            <Tape color={resting}>
              <TapeWords title={t(party.ended ? 'ended' : 'ask')} artist={t('tagline')} />
            </Tape>
          )}
        </div>
      </section>

      <aside class="wall-side">
        {!party.ended && (
          <div class="wall-qr">
            <Qr text={guestLink} label={t('scan')} />
            <div>
              <b>{t('scan')}</b>
              <span>{t('orOpen')}</span>
              <bdi dir="ltr">
                <Address link={guestLink} />
              </bdi>
            </div>
          </div>
        )}
        {!party.ended && <Rows title={t('upNext')} songs={next} t={t} />}
        {!party.ended && <Rows title={t('wanted')} songs={wanted} t={t} fill />}
        {party.sponsor && (
          <p class="wall-sponsor" dir="auto">
            <b>{party.sponsor.name}</b> {party.sponsor.line}
          </p>
        )}
      </aside>

      {card && <CardShow key={card.turn} card={card.words} onDone={finish} />}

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

/** Cards the DJ said yes to, opened one after another. An empty card clears the wall. */
const useCards = () => {
  const [line, setLine] = useState<{ turn: number; words: Card }[]>([]);
  const turn = useRef(0);
  const take = useCallback((words: Card | null) => {
    if (!words) return setLine([]);
    const next = { turn: ++turn.current, words };
    // Pressed twice, it still plays once.
    setLine((now) => (now.some((one) => one.words.id === words.id) ? now : [...now, next]));
  }, []);
  const finish = useCallback(() => setLine((now) => now.slice(1)), []);
  return { card: line[0], take, finish };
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
