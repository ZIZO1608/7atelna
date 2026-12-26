import { useState } from 'preact/hooks';
import { LIMITS, SAYINGS, type Battle, type Card, type CardAction, type DjAction, type DjSong, type Party, type Saying } from '../../../shared/types.ts';
import { useBattle } from '../lib/battle.ts';
import type { DjApi } from '../lib/api.ts';
import { clock } from '../lib/format.ts';
import type { Say } from '../lib/lang.ts';
import { byVotes } from '../lib/live.ts';
import { recall, remember } from '../lib/store.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/parts.tsx';
import { SAY_TAPE, wordsOf } from '../ui/SayShow.tsx';
import { CardsTab } from './CardsTab.tsx';

type Props = {
  party: Party;
  cards: ReadonlyMap<number, Card>;
  songs: ReadonlyMap<number, DjSong>;
  battle: Battle | null;
  skew: number;
  t: Say;
  api: DjApi;
  onCard: (card: Card, action: CardAction) => void;
  onSay: (say: Saying) => void;
  act: (song: DjSong, action: DjAction) => void;
  onClose: () => void;
  onFail: () => void;
  onTell: (text: string, tone?: 'good') => void;
};

const TABS = { cards: 'cards', say: 'say', countdown: 'countdown', battle: 'battleTab' } as const;
type Tab = keyof typeof TABS;

/** Everything the DJ can put on the big screen, behind one button. */
export const ScreenSheet = (props: Props) => {
  const { party, cards, battle, songs, skew, t, api, onCard, onSay, act, onClose, onFail, onTell } = props;
  const waiting = [...cards.values()].filter((card) => card.status === 'new').length;
  const [tab, setTab] = useState<Tab>(() => {
    if (waiting) return 'cards';
    if (battle && party.battles) return 'battle';
    return recall('dj-screen') === 'countdown' ? 'countdown' : 'say';
  });
  const tabs = (Object.keys(TABS) as Tab[]).filter((one) => one !== 'battle' || party.battles);
  return (
    <Sheet title={t('onScreenTitle')} onClose={onClose} t={t}>
      <div class="tabs tabs-wide" role="group">
        {tabs.map((one) => (
          <button type="button" key={one} aria-pressed={tab === one} onClick={() => (setTab(one), remember('dj-screen', one))}>
            {t(TABS[one])}
            {one === 'cards' && waiting > 0 && <b class="num">{waiting}</b>}
          </button>
        ))}
      </div>
      {tab === 'cards' && <CardsTab cards={cards} skew={skew} t={t} api={api} onAct={onCard} onFail={onFail} />}
      {tab === 'say' && <SayTab t={t} onSay={onSay} onClear={() => void api.clearScreen().catch(onFail)} />}
      {tab === 'countdown' && <CountdownTab party={party} t={t} api={api} onFail={onFail} onTell={onTell} />}
      {tab === 'battle' && <BattleTab battle={battle} songs={songs} skew={skew} t={t} api={api} act={act} onFail={onFail} />}
    </Sheet>
  );
};

const SayTab = ({ t, onSay, onClear }: { t: Say; onSay: (say: Saying) => void; onClear: () => void }) => {
  const [own, setOwn] = useState('');
  const ready = SAYINGS.filter((kind) => kind !== 'own').map((kind): Saying => ({ kind, text: '' }));
  return (
    <>
      <p class="hint">{t('sayText')}</p>
      <div class="say-ready">
        {ready.map((say) => (
          <button type="button" key={say.kind} data-tape={SAY_TAPE[say.kind]} onClick={() => onSay(say)}>
            {wordsOf(say, t)}
          </button>
        ))}
      </div>
      <form
        class="say-own"
        onSubmit={(event) => {
          event.preventDefault();
          onSay({ kind: 'own', text: own.trim() });
          setOwn('');
        }}
      >
        <label class="field">
          <span>{t('sayOwn')}</span>
          <input class="input" maxLength={LIMITS.sayText} dir={own ? 'auto' : undefined} placeholder={t('sayOwnHint')} value={own} onInput={(e) => setOwn(e.currentTarget.value)} />
        </label>
        <button class="btn btn-main" disabled={!own.trim()}>
          <Icon name="play" size={18} />
          {t('sayShow')}
        </button>
      </form>
      <button type="button" class="btn" onClick={onClear}>
        <Icon name="close" />
        {t('cardClear')}
      </button>
    </>
  );
};

/** The next time a clock on the wall shows this. */
const nextTime = (time: string): number | null => {
  const [hour, minute] = time.split(':').map(Number);
  if (hour === undefined || minute === undefined || Number.isNaN(hour + minute)) return null;
  const at = new Date();
  at.setHours(hour, minute, 0, 0);
  if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);
  return at.getTime();
};

const isNewYearNight = (): boolean => {
  const soon = new Date(Date.now() + 24 * 3_600_000);
  return soon.getMonth() === 0 && soon.getDate() <= 2;
};

type CountdownProps = { party: Party; t: Say; api: DjApi; onFail: () => void; onTell: Props['onTell'] };

const CountdownTab = ({ party, t, api, onFail, onTell }: CountdownProps) => {
  const [kind, setKind] = useState<'newyear' | 'party'>(() => party.countdown?.kind ?? (isNewYearNight() ? 'newyear' : 'party'));
  const [text, setText] = useState(party.countdown?.text ?? '');
  const [time, setTime] = useState('00:00');
  const set = (to: { seconds: number } | { at: number }) =>
    api.countdown({ ...to, kind, text }).then(() => onTell(t('countIsSet', { time: clock('at' in to ? to.at : Date.now() + to.seconds * 1000) }), 'good'), onFail);
  const { countdown } = party;
  return (
    <>
      <p class="hint">{t('countdownText')}</p>
      {countdown && (
        <div class="count-set">
          <b>{t('countIsSet', { time: clock(countdown.at) })}</b>
          <button type="button" class="btn" onClick={() => void api.countdown({}).then(() => onTell(t('countStopped')), onFail)}>
            <Icon name="close" />
            {t('countStop')}
          </button>
        </div>
      )}
      <div class="tabs tabs-wide" role="group">
        {(['newyear', 'party'] as const).map((one) => (
          <button type="button" key={one} aria-pressed={kind === one} onClick={() => setKind(one)}>
            {t(one === 'newyear' ? 'countKindNewYear' : 'countKindParty')}
          </button>
        ))}
      </div>
      <label class="field">
        <span>{t('countWords')}</span>
        <input class="input" maxLength={LIMITS.sayText} dir={text ? 'auto' : undefined} placeholder={t(kind === 'newyear' ? 'countWish' : 'countGo')} value={text} onInput={(e) => setText(e.currentTarget.value)} />
      </label>
      <div class="two">
        {[60, 10].map((n) => (
          <button type="button" key={n} class="btn btn-warm" onClick={() => void set({ seconds: n })}>
            {t('countNow', { n })}
          </button>
        ))}
      </div>
      <form
        class="say-own"
        onSubmit={(event) => {
          event.preventDefault();
          const at = nextTime(time);
          if (at) void set({ at });
        }}
      >
        <label class="field">
          <span>{t('countAt')}</span>
          <input class="input" type="time" required value={time} onInput={(e) => setTime(e.currentTarget.value)} />
        </label>
        <button class="btn btn-main">{t('countSet')}</button>
      </form>
    </>
  );
};

type BattleProps = { battle: Battle | null; songs: ReadonlyMap<number, DjSong>; skew: number; t: Say; api: DjApi; act: Props['act']; onFail: () => void };
const KEPT_SECONDS = 600;

const BattleTab = ({ battle, songs, skew, t, api, act, onFail }: BattleProps) => {
  const now = useBattle(battle, skew, KEPT_SECONDS);
  const [chosen, setChosen] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const run = (work: Promise<unknown>) => {
    setBusy(true);
    void work.catch(onFail).finally(() => setBusy(false));
  };

  if (now) {
    const { left, phase, winner } = now;
    const { sides } = now.battle;
    const best = winner === null ? undefined : songs.get(sides[winner].song);
    return (
      <>
        <p class="battle-state" role="status">
          {phase === 'voting' ? t('seconds', { n: left }) : t(phase === 'counting' ? 'battleCounting' : winner === null ? 'battleTie' : 'battleWon')}
        </p>
        <ul class="battle-list">
          {sides.map((side, i) => (
            <li key={side.song} data-tape={side.color} class={winner === i ? 'won' : ''}>
              <span class="count">{side.votes}</span>
              <span class="words">
                <b dir="auto">{side.title}</b>
                <small dir="auto">{side.artist}</small>
              </span>
            </li>
          ))}
        </ul>
        {best && best.status === 'new' && (
          <button type="button" class="btn btn-main" onClick={() => act(best, 'first')}>
            {t('battleNext', { title: best.title })}
          </button>
        )}
        <button type="button" class="btn" disabled={busy} onClick={() => (setChosen([]), run(api.stopBattle()))}>
          {t(phase === 'over' ? 'battleAgain' : 'battleStop')}
        </button>
      </>
    );
  }

  const list = [...songs.values()].filter((song) => song.status === 'new' || song.status === 'next').sort(byVotes);
  // A song can leave the list while it is chosen here.
  const [a, b] = chosen.filter((id) => list.some((song) => song.id === id));
  const press = (id: number) => setChosen(id === a || id === b ? [a, b].filter((one): one is number => one !== undefined && one !== id) : [...(b === undefined ? [a] : [b]), id].filter((one): one is number => one !== undefined));
  return (
    <>
      <p class="hint">{t(list.length < 2 ? 'battleNeeds' : 'battleText')}</p>
      <ul class="battle-pick">
        {list.map((song) => (
          <li key={song.id}>
            <button type="button" data-tape={song.color} aria-pressed={song.id === a || song.id === b} onClick={() => press(song.id)}>
              <span class="count">{song.votes}</span>
              <span class="words">
                <b dir="auto">{song.title}</b>
                <small dir="auto">{song.artist}</small>
              </span>
              <Icon name="check" />
            </button>
          </li>
        ))}
      </ul>
      {list.length >= 2 && (
        <button type="button" class="btn btn-main battle-go" disabled={busy || a === undefined || b === undefined} onClick={() => a !== undefined && b !== undefined && run(api.startBattle([a, b]))}>
          {t('battleStart')}
        </button>
      )}
    </>
  );
};
