import type { Card, CardAction } from '../../../shared/types.ts';
import type { DjApi } from '../lib/api.ts';
import { useTick } from '../lib/hooks.ts';
import type { Say } from '../lib/lang.ts';
import { CARD_TAPE, CardArt } from '../ui/CardArt.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/parts.tsx';

/** After this long every card has left the screen, even with a few in line. */
const ON_SCREEN_MS = 120_000;

type Props = { cards: ReadonlyMap<number, Card>; skew: number; t: Say; api: DjApi; onAct: (card: Card, action: CardAction) => void; onClose: () => void; onFail: () => void };

/** Greeting cards from the guests. Nothing reaches the big screen without a press here. */
export const CardsSheet = ({ cards, skew, t, api, onAct, onClose, onFail }: Props) => {
  useTick(10_000);
  const all = [...cards.values()];
  const waiting = all.filter((card) => card.status === 'new');
  const before = all.filter((card) => card.status !== 'new').sort((a, b) => b.changedAt - a.changedAt);
  const recent = all.some((card) => card.status === 'shown' && Date.now() + skew - card.changedAt < ON_SCREEN_MS);

  const row = (card: Card) => {
    const { writer } = card;
    const isNew = card.status === 'new';
    return (
      <li key={card.id} class="dj-card" data-tape={CARD_TAPE[card.design]}>
        <span class="card-thumb">
          <CardArt design={card.design} />
        </span>
        <div class="dj-card-words">
          {card.to && <b dir="auto">{t('cardFor', { name: card.to })}</b>}
          <p dir="auto">{card.text}</p>
          {card.from && <small dir="auto">{t('by', { name: card.from })}</small>}
        </div>
        <div class="dj-card-acts">
          <button type="button" class={`btn ${isNew ? 'btn-main' : ''}`} onClick={() => onAct(card, 'show')}>
            <Icon name="play" size={18} />
            {t(isNew ? 'cardShow' : 'cardAgain')}
          </button>
          {isNew && (
            <button type="button" class="btn" onClick={() => onAct(card, 'skip')}>
              {t('skip')}
            </button>
          )}
          {writer && (
            <button
              type="button"
              class={`icon-btn ${writer.muted ? 'muted' : ''}`}
              aria-pressed={writer.muted}
              aria-label={t(writer.muted ? 'unmute' : 'mute', { name: card.from || t('someone') })}
              title={t(writer.muted ? 'unmute' : 'mute', { name: card.from || t('someone') })}
              onClick={() => void api.mute(writer.guestId, !writer.muted).catch(onFail)}
            >
              <Icon name="mute" />
            </button>
          )}
        </div>
      </li>
    );
  };

  return (
    <Sheet title={t('cards')} onClose={onClose} t={t}>
      {recent && (
        <button type="button" class="btn btn-warm btn-wide" onClick={() => void api.clearScreen().catch(onFail)}>
          <Icon name="close" />
          {t('cardClear')}
        </button>
      )}
      {waiting.length ? <ul class="dj-cards">{waiting.map(row)}</ul> : <p class="hint">{t('cardsNone')}</p>}
      {before.length > 0 && (
        <details class="history">
          <summary>{t('cardsBefore', { n: before.length })}</summary>
          <ul class="dj-cards">{before.map(row)}</ul>
        </details>
      )}
    </Sheet>
  );
};
