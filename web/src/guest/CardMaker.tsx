import { useState } from 'preact/hooks';
import { CARD_DESIGNS, LIMITS, type Card, type CardDesign, type CardWords } from '../../../shared/types.ts';
import type { GuestApi } from '../lib/api.ts';
import { clock } from '../lib/format.ts';
import type { Say } from '../lib/lang.ts';
import { recall, remember } from '../lib/store.ts';
import { CARD_TAPE, CardArt } from '../ui/CardArt.tsx';
import { CardShow } from '../ui/CardShow.tsx';
import { Icon } from '../ui/Icon.tsx';
import { wakeSound } from '../ui/sound.ts';
import { Sheet } from '../ui/parts.tsx';

/** The card as it will look on the big screen, over the whole phone. */
export const CardPreview = ({ card, t, onClose }: { card: CardWords; t: Say; onClose: () => void }) => (
  <div class="card-preview" role="dialog" aria-modal="true" aria-label={t('cardTitle')} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
    <CardShow card={card} onDone={onClose} />
    <button type="button" class="icon-btn" aria-label={t('close')} ref={(el) => el?.focus({ preventScroll: true })} onClick={onClose}>
      <Icon name="close" />
    </button>
  </div>
);

type MakerProps = { api: GuestApi; t: Say; onSent: (card: Card) => void; onFail: (error: unknown) => void; onClose: () => void };

export const CardMaker = ({ api, t, onSent, onFail, onClose }: MakerProps) => {
  const [design, setDesign] = useState<CardDesign>('birthday');
  const [to, setTo] = useState('');
  const [text, setText] = useState('');
  const [from, setFrom] = useState(() => recall('name') ?? '');
  const [watching, setWatching] = useState(false);
  const [busy, setBusy] = useState(false);

  const tidy = (words: string) => words.replace(/\s+/g, ' ').trim();
  const card: CardWords = { design, to: tidy(to), text: tidy(text), from: tidy(from) };

  const send = async () => {
    setBusy(true);
    if (card.from) remember('name', card.from);
    try {
      onSent((await api.sendCard(card)).card);
      onClose();
    } catch (error) {
      onFail(error);
      setBusy(false);
    }
  };

  if (watching) return <CardPreview card={card} t={t} onClose={() => setWatching(false)} />;

  return (
    <Sheet title={t('cardTitle')} onClose={onClose} t={t}>
      <div class="designs" role="group" aria-label={t('cardOccasion')}>
        {CARD_DESIGNS.map((one) => (
          <button type="button" key={one} class="design" data-tape={CARD_TAPE[one]} aria-pressed={one === design} onClick={() => setDesign(one)}>
            <CardArt design={one} />
            <span>{t(one)}</span>
          </button>
        ))}
      </div>
      <label class="field">
        <span>{t('cardTo')}</span>
        <input class="input" value={to} maxLength={LIMITS.name} autocomplete="off" dir={to ? 'auto' : undefined} onInput={(e) => setTo(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span class="card-count">
          {t('cardText')} <small class="num">{LIMITS.cardText - text.length}</small>
        </span>
        <textarea class="input card-words" rows={2} value={text} maxLength={LIMITS.cardText} dir={text ? 'auto' : undefined} onInput={(e) => setText(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span>{t('yourName')}</span>
        <input class="input" value={from} maxLength={LIMITS.name} autocomplete="nickname" dir={from ? 'auto' : undefined} onInput={(e) => setFrom(e.currentTarget.value)} />
      </label>
      <div class="card-acts">
        <button type="button" class="btn" disabled={!card.text || busy} onClick={() => (void wakeSound(), setWatching(true))}>
          <Icon name="play" size={18} />
          {t('cardPreview')}
        </button>
        <button type="button" class="btn btn-main" disabled={!card.text || busy} onClick={send}>
          {t(busy ? 'sending' : 'send')}
        </button>
      </div>
    </Sheet>
  );
};

const statusOf = (card: Card, t: Say): string => (card.status === 'new' ? t('mineNew') : card.status === 'shown' ? t('cardShownAt', { time: clock(card.changedAt) }) : t('mineSkipped'));

type MineProps = { cards: ReadonlyMap<number, Card>; t: Say; onWatch: (card: Card) => void; onStory: (card: Card) => void; onTakeBack: (card: Card) => void };

/** The cards this guest sent, and where each one stands. */
export const MyCards = ({ cards, t, onWatch, onStory, onTakeBack }: MineProps) => {
  if (cards.size === 0) return null;
  return (
    <section class="rack">
      <h2>{t('myCards')}</h2>
      <ul>
        {[...cards.values()].reverse().map((card) => (
          <li key={card.id} class="spine" data-tape={CARD_TAPE[card.design]}>
            <button type="button" class="card-row" aria-label={`${t('cardPlay')}: ${card.text}`} onClick={() => (void wakeSound(), onWatch(card))}>
              <span class="card-thumb">
                <CardArt design={card.design} />
              </span>
              <span class="words">
                <b dir="auto">{card.to ? t('cardFor', { name: card.to }) : card.text}</b>
                <small>{statusOf(card, t)}</small>
              </span>
            </button>
            <button type="button" class="icon-btn" aria-label={`${t('cardStory')}: ${card.text}`} title={t('cardStory')} onClick={() => onStory(card)}>
              <Icon name="share" />
            </button>
            {card.status === 'new' && (
              <button type="button" class="icon-btn" aria-label={`${t('takeBack')}: ${card.text}`} title={t('takeBack')} onClick={() => onTakeBack(card)}>
                <Icon name="close" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};
