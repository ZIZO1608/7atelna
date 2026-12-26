import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { REACTIONS, type Card, type CardAction, type Countdown, type DjAction, type DjSong, type Saying } from '../../../shared/types.ts';
import { Failure, type DjApi } from '../lib/api.ts';
import { useSecondsLeft } from '../lib/countdown.ts';
import { clock, runDown } from '../lib/format.ts';
import { copyText, useNote, useStayAwake, useTick } from '../lib/hooks.ts';
import type { Lang, Say } from '../lib/lang.ts';
import { byLastChange, byLine, byNewest, byVotes, pick, useLive } from '../lib/live.ts';
import { recall, remember } from '../lib/store.ts';
import { useTour } from '../tour/useTour.ts';
import { Icon } from '../ui/Icon.tsx';
import { Brand, NoteBar, Sheet } from '../ui/parts.tsx';
import { Deck } from './Deck.tsx';
import { EXAMPLE_ID, exampleSong, practise } from './example.ts';
import { useFolder } from './folder.ts';
import { History } from './History.tsx';
import { MoreSheet } from './MoreSheet.tsx';
import { usePreview } from './preview.ts';
import { Row, type RowActions } from './Row.tsx';
import { BreakBar, BreakSheet } from './Break.tsx';
import { ScreenSheet } from './ScreenSheet.tsx';
import { SettingsSheet } from './SettingsSheet.tsx';
import { djTours } from './tours.ts';
import { useKeys } from './useKeys.ts';
import { useOnePress } from './useOnePress.ts';
import { useSteadyOrder } from './useSteadyOrder.ts';

type Props = { api: DjApi; guestLink: string; language: { lang: Lang; t: Say; flip: () => void }; tour?: boolean };

/** How long before the end the DJ hears about it: enough to save the files, or to go on for longer. */
const SOON_MS = 15 * 60_000;
/** From here on the countdown has a line of its own on the DJ's page. */
const COUNT_SOON = 10 * 60;
const HOUR_MS = 3_600_000;

export const DjApp = ({ api, guestLink, language, tour = true }: Props) => {
  const { lang, t, flip } = language;
  const [hype, setHype] = useState<number[]>(REACTIONS.map(() => 0));
  const { live } = useLive(api.connect, { react: (counts) => setHype((now) => now.map((n, i) => n + (counts[i] ?? 0))) });
  const { party, songs, cards, up, skew } = live;
  const { note, show, hide } = useNote();
  useTick(20_000);
  const [order, setOrder] = useState<'votes' | 'newest'>(recall('dj-order') === 'newest' ? 'newest' : 'votes');
  const [example, setExample] = useState(() => exampleSong(t));
  const [more, setMore] = useState<number | null>(null);
  const [settings, setSettings] = useState(false);
  const [resting, setResting] = useState(false);
  const [screenOpen, setScreenOpen] = useState(false);
  const [warn, setWarn] = useState<DjSong | null>(null);
  useStayAwake();

  // The practice request steps aside as soon as a real one arrives.
  const practising = songs.size === 0;
  const shown = useMemo<ReadonlyMap<number, DjSong>>(() => (practising ? new Map([[EXAMPLE_ID, example]]) : songs), [practising, example, songs]);

  const playing = pick(shown, 'playing', byLine)[0];
  const next = useMemo(() => pick(shown, 'next', byLine), [shown]);
  const sorted = useMemo(() => pick(shown, 'new', order === 'votes' ? byVotes : byNewest), [shown, order]);
  const { list: waiting, hands } = useSteadyOrder(sorted);
  const played = useMemo(() => pick(songs, 'played', byLastChange), [songs]);
  const skipped = useMemo(() => pick(songs, 'skipped', byLastChange), [songs]);

  const failed = useCallback(() => show(t('failed'), 'bad'), [show, t]);
  const { folder, saving, choose, reconnect } = useFolder(api, songs, () => show(t('folderAgain'), 'bad'));
  const preview = usePreview(api, useCallback(() => show(t('previewNone')), [show, t]));

  // The button that stops a sample leaves the list together with its song, so the sound goes too.
  const sounding = preview.playing?.song;
  useEffect(() => {
    if (sounding !== undefined && shown.get(sounding)?.status !== 'new') preview.stop();
  }, [sounding, shown]);

  // Counting starts again with every song.
  useEffect(() => setHype(REACTIONS.map(() => 0)), [playing?.id]);
  useEffect(() => {
    const waitingCount = practising ? 0 : sorted.length;
    document.title = waitingCount ? `(${waitingCount}) ${t('brand')}` : t('brand');
  }, [practising, sorted.length, t]);

  /** The song of this page's last press, for the undo key. Another page may have pressed something since. */
  const pressed = useRef<number | null>(null);
  const undo = useCallback(
    (song: number) => {
      pressed.current = null;
      api.undo(song).catch((error: unknown) => {
        const late = refused(error, 'not-found');
        if (!late) pressed.current ??= song;
        show(t(late ? 'undoLate' : 'failed'), 'bad');
      });
    },
    [api, show, t],
  );

  const act = useCallback(
    (song: DjSong, action: DjAction) => {
      if (song.id === EXAMPLE_ID) return setExample((now) => practise(now, action));
      pressed.current = song.id;
      api.act(song.id, action).then(
        () => show(`${song.title}: ${t(DONE[action])}`, 'plain', { label: t('undo'), run: () => undo(song.id) }),
        // An old song cannot come back while someone else's new request for it is waiting.
        (error: unknown) => show(t(refused(error, 'bad-request') ? 'alreadyListed' : 'failed'), 'bad'),
      );
    },
    [api, show, t, undo],
  );

  const tellScreens = ({ screens }: { screens: number }) => show(t(screens ? 'cardShowing' : 'cardNoScreen'), screens ? 'good' : 'bad');
  const actCard = (card: Card, action: CardAction) => {
    // The undo key is for the last press, and a card has its own way back.
    pressed.current = null;
    void api.card(card.id, action).then((answer) => action === 'show' && tellScreens(answer), failed);
  };
  const sayOnScreen = (say: Saying) => void api.say(say).then(tellScreens, failed);
  const cardsWaiting = [...cards.values()].filter((card) => card.status === 'new').length;

  const on: RowActions = {
    act,
    more: (song) => {
      hide();
      setSettings(false);
      setMore(song.id);
    },
    copy: (song) => void copyText(song.search).then((done) => (done ? show(t('copied'), 'good') : failed())),
    listen: (song) => {
      if (song.status !== 'new') return;
      if (song.id === EXAMPLE_ID) return show(t('previewNone'));
      if (preview.playing?.song === song.id) return preview.stop();
      if (recall('dj-listen') === 'ok') return void preview.start(song.id);
      setWarn(song);
    },
  };

  const chosen = useKeys({ waiting, next, on, undo: () => pressed.current !== null && undo(pressed.current) });
  const onePress = useOnePress();
  useTour({ tours: tour ? djTours : NO_TOURS, lang, autoStart: 'dj-start' });

  if (!party) return <main class="door" aria-busy="true" />;
  const opened = more === null ? undefined : shown.get(more);
  const now = Date.now() + skew;
  const over = party.endsAt <= now;
  const goOn = async () => {
    await api.settings({ longer: true });
    show(t('djLonger', { time: clock(Math.max(now, party.endsAt) + HOUR_MS) }), 'good');
  };

  return (
    <div class="dj">
      <div class="dj-page">
        {!up && <div class="offline">{t('offline')}</div>}
        <header class="dj-head">
          <Brand t={t} playing={Boolean(playing)} />
          <span class="dj-party">
            <b dir="auto">{party.name}</b>
            <small>{t('online', { n: party.online })}</small>
          </span>
          <label class="switch" data-tour="open">
            <input type="checkbox" role="switch" checked={party.open && !over} disabled={over} onChange={(e) => void api.settings({ open: e.currentTarget.checked }).catch(failed)} />
            <i />
            <span>{t(over ? 'ended' : party.open ? 'requestsOpen' : 'requestsClosed')}</span>
          </label>
          {party.breaks && !over && (
            <button type="button" class={`icon-btn break-btn ${party.backAt ? 'on' : ''}`} data-tour="break" aria-label={t('break')} title={t('break')} onClick={() => (hide(), setMore(null), setSettings(false), setResting(true))}>
              <Icon name="cup" />
            </button>
          )}
          <FolderButton folder={folder} t={t} onChoose={choose} onReconnect={reconnect} anyFiles={[...songs.values()].some((song) => song.file)} />
          <span class="dj-tools">
            <button type="button" class={`btn cards-btn ${cardsWaiting ? 'btn-warm' : ''}`} data-tour="cards" aria-label={cardsWaiting ? `${t('onScreenTitle')}, ${t('cards')} ${cardsWaiting}` : t('onScreenTitle')} title={t('onScreenTitle')} onClick={() => (hide(), setMore(null), setSettings(false), setScreenOpen(true))}>
              <Icon name="screen" />
              <span>{t('onScreen')}</span>
              {cardsWaiting > 0 && <b class="num">{cardsWaiting}</b>}
            </button>
            <button type="button" class="icon-btn" aria-label={t('help')} title={t('help')} data-tour-start="dj-start">
              <Icon name="help" />
            </button>
            <button type="button" class="icon-btn" aria-label={t('settings')} title={t('settings')} onClick={() => (hide(), setMore(null), setSettings(true))}>
              <Icon name="gear" />
            </button>
            <button type="button" class="lang-btn" lang={lang === 'ar' ? 'en' : 'ar'} onClick={flip}>
              {t('otherLang')}
            </button>
          </span>
        </header>
        {party.endsAt - now <= SOON_MS && <EndBar text={over ? t('djEnded') : t('djEndsSoon', { time: clock(party.endsAt) })} t={t} onLonger={() => goOn().catch(failed)} />}
        {party.backAt && !over && <BreakBar backAt={party.backAt} skew={skew} t={t} onBack={() => void api.takeBreak(0).catch(failed)} />}
        {party.countdown && <CountBar countdown={party.countdown} skew={skew} t={t} onStop={() => void api.countdown({}).then(() => show(t('countStopped')), failed)} />}

        <div class="dj-body" onClickCapture={onePress}>
          <Deck playing={playing} next={next} hype={hype} t={t} on={on} saving={saving} chosen={chosen} />
          <main class="dj-list">
            <div class="dj-list-head">
              <h2>
                {t('requests')} {!practising && <span class="num">{waiting.length}</span>}
              </h2>
              <div class="tabs" role="group">
                {(['votes', 'newest'] as const).map((way) => (
                  <button type="button" key={way} aria-pressed={order === way} onClick={() => (setOrder(way), remember('dj-order', way))}>
                    {t(way === 'votes' ? 'mostWanted' : 'newest')}
                  </button>
                ))}
              </div>
            </div>
            {practising && (
              <p class="dj-empty">
                <b>{t('listEmpty')}</b> {t('listEmptyText')}
              </p>
            )}
            <ul {...hands}>
              {waiting.map((song, i) => (
                <Row
                  key={song.id}
                  song={song}
                  t={t}
                  on={on}
                  playing={preview.playing}
                  saving={saving === song.file?.id}
                  chosen={chosen === song.id}
                  first={i === 0}
                  fetchUrl={song.file && !song.file.savedAt && folder.state !== 'on' ? api.fileUrl(song.file.id) : undefined}
                  onFetched={(file) => void api.fileSaved(file).catch(() => undefined)}
                />
              ))}
            </ul>
            <History played={played} skipped={skipped} t={t} act={act} />
          </main>
        </div>
      </div>

      {opened && <MoreSheet song={opened} t={t} act={act} api={api} onClose={() => setMore(null)} onFail={failed} />}
      {settings && <SettingsSheet party={party} guestLink={guestLink} t={t} api={api} onClose={() => setSettings(false)} onFail={failed} onTell={show} />}
      {resting && <BreakSheet t={t} onClose={() => setResting(false)} onPick={(minutes) => (setResting(false), void api.takeBreak(minutes).catch(failed))} />}
      {screenOpen && <ScreenSheet party={party} cards={cards} songs={songs} battle={live.battle} skew={skew} t={t} api={api} onCard={actCard} onSay={sayOnScreen} act={act} onClose={() => setScreenOpen(false)} onFail={failed} onTell={show} />}
      {warn && (
        <Sheet title={t('listen')} onClose={() => setWarn(null)} t={t}>
          <p>{t('previewWarn')}</p>
          <button
            type="button"
            class="btn btn-main btn-wide"
            onClick={() => {
              remember('dj-listen', 'ok');
              setWarn(null);
              void preview.start(warn.id);
            }}
          >
            {t('previewGo')}
          </button>
        </Sheet>
      )}
      {preview.video && (
        <Sheet title={t('listen')} onClose={preview.closeVideo} t={t}>
          <iframe class="video" src={`https://www.youtube-nocookie.com/embed/${preview.video}?autoplay=1`} title="YouTube" allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin" allowFullScreen />
        </Sheet>
      )}
      {preview.page && (
        <Sheet title={t('listen')} onClose={preview.closePage} t={t}>
          <a class="btn btn-main btn-wide" href={preview.page} target="_blank" rel="noopener noreferrer">
            <Icon name="out" />
            {t('openLink', { host: new URL(preview.page).hostname.replace(/^www\./, '') })}
          </a>
        </Sheet>
      )}
      <NoteBar note={note} onClose={hide} t={t} />
    </div>
  );
};

const NO_TOURS: typeof djTours = [];

/** What the message says after each press. */
const DONE = { next: 'upNext', first: 'upNext', play: 'nowPlaying', done: 'actDone', skip: 'skip', back: 'requests', 'ask-file': 'askedFile' } as const;

const refused = (error: unknown, code: Failure['code']): boolean => error instanceof Failure && error.code === code;

/** When the time is up the phones say goodbye and the files go. The DJ hears it first, and can go on for longer. */
const EndBar = ({ text, t, onLonger }: { text: string; t: Say; onLonger: () => Promise<void> }) => {
  const [busy, setBusy] = useState(false);
  return (
    <div class="end-bar" role="status">
      <span>{text}</span>
      <button type="button" class="btn" disabled={busy} onClick={() => (setBusy(true), void onLonger().finally(() => setBusy(false)))}>
        {t('oneMoreHour')}
      </button>
    </div>
  );
};

/** The DJ keeps the list in sight while the room counts, and can still call it off. */
const CountBar = ({ countdown, skew, t, onStop }: { countdown: Countdown; skew: number; t: Say; onStop: () => void }) => {
  const left = useSecondsLeft(countdown.at, skew, COUNT_SOON, 0);
  return left === null ? null : (
    <div class="end-bar count-bar" role="timer">
      <b>{t('countBar', { time: runDown(left) })}</b>
      <button type="button" class="btn" onClick={onStop}>
        {t('countStop')}
      </button>
    </div>
  );
};

type FolderProps = { folder: ReturnType<typeof useFolder>['folder']; t: Say; onChoose: () => Promise<void>; onReconnect: () => Promise<void>; anyFiles: boolean };

const FolderButton = ({ folder, t, onChoose, onReconnect, anyFiles }: FolderProps) => {
  if (folder.state === 'unsupported') {
    if (!anyFiles) return null;
    return (
      <span class="folder-note" data-tour="folder">
        {t(window.isSecureContext ? 'folderOff' : 'folderHttp')}
      </span>
    );
  }
  const label = folder.state === 'on' ? t('folderOn', { name: folder.name }) : t(folder.state === 'ask' ? 'folderAgain' : 'folderPick');
  return (
    <button type="button" class={`btn folder ${folder.state === 'on' ? 'on' : folder.state === 'ask' ? 'btn-warm' : ''}`} data-tour="folder" title={label} onClick={() => void (folder.state === 'ask' ? onReconnect() : onChoose())}>
      <Icon name="folder" />
      <span>{label}</span>
    </button>
  );
};
