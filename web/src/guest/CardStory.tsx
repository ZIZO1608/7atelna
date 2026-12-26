import type { CardWords } from '../../../shared/types.ts';
import type { Say } from '../lib/lang.ts';
import { drawCardStory } from '../lib/cardStory.tsx';
import { CARD_TAPE } from '../ui/CardArt.tsx';
import { StoryView } from './StoryView.tsx';

type Props = { card: CardWords; party: string; site: string; t: Say; onClose: () => void; onFail: () => void };

/** A greeting card as a picture for a story. */
export const CardStory = ({ card, party, site, t, onClose, onFail }: Props) => (
  <StoryView draw={() => drawCardStory({ card, party, brand: t('brand'), site })} file="hattelna-card.png" tape={CARD_TAPE[card.design]} label={t('cardStory')} alt={`${t('cardTitle')}: ${card.text}`} t={t} onClose={onClose} onFail={onFail} />
);
