import { useEffect, useRef } from 'preact/hooks';
import type { CardDesign, CardWords } from '../../../shared/types.ts';
import { say } from '../lib/lang.ts';
import { CARD_TAPE, CardArt } from './CardArt.tsx';
import { playCard } from './sound.ts';
import { startSparks } from './sparks.ts';
import { Tape, TapeWords } from './Tape.tsx';
import '../styles/card.css';

export const WISH = { birthday: 'birthdayWish', wedding: 'weddingWish', love: 'loveWish', newyear: 'newyearWish', eid: 'eidWish' } as const satisfies Record<CardDesign, string>;

/** Seconds. The case lands, shows its cover, opens, and then the message is written. */
const OPENS = 2.3;
const WRITES = 3.7;
const PER_WORD = 0.26;
const LEAVES = 0.8;
/** Time to read it out loud once and still look at it. */
const holdFor = (words: number): number => 6 + words * 0.25;

export const isArabic = (text: string): boolean => /[\u0600-\u06ff]/.test(text);

/** A greeting card: a cassette case that drops in, swings open, and writes its message by hand. */
export const CardShow = ({ card, onDone }: { card: CardWords; onDone: () => void }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  // The card speaks its writer's language, whatever language the page is in.
  const lang = isArabic(card.text) ? 'ar' : 'en';
  const words = card.text.split(' ');
  const signs = WRITES + words.length * PER_WORD + 0.3;
  const ends = signs + holdFor(words.length);
  const size = card.text.length <= 28 ? 'short' : card.text.length <= 58 ? 'middle' : 'long';
  const wish = say(lang, WISH[card.design]);

  useEffect(() => playCard(card.design, OPENS), [card.design]);

  useEffect(() => {
    let stop = () => {};
    const open = setTimeout(() => {
      if (canvas.current) stop = startSparks(canvas.current, card.design, (ends - WRITES - 1) * 1000);
    }, (OPENS + 0.8) * 1000);
    const over = setTimeout(() => done.current(), (ends + LEAVES) * 1000);
    return () => {
      clearTimeout(open);
      clearTimeout(over);
      stop();
    };
  }, [card.design, ends]);

  return (
    <div class="show" data-tape={CARD_TAPE[card.design]} dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang} style={{ '--opens': `${OPENS}s`, '--ends': `${ends}s`, '--leaves': `${LEAVES}s` }}>
      <div class="show-room" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <canvas ref={canvas} class="show-sparks" aria-hidden="true" />
      <div class="show-fly">
        <div class="show-stage">
          <div class="show-case">
            <div class="show-tray">
              <Tape color={CARD_TAPE[card.design]} spin wind={0.35}>
                <TapeWords title={wish} artist="" />
              </Tape>
              <div class="show-pop">
                <CardArt design={card.design} />
              </div>
            </div>
            <div class="show-lid">
              <div class="show-cover" aria-hidden="true">
                <CardArt design={card.design} />
                <b dir="auto">{card.to ? say(lang, 'cardFor', { name: card.to }) : wish}</b>
              </div>
              <div class="show-paper">
                {card.to && <p class="show-to">{say(lang, 'cardFor', { name: card.to })}</p>}
                <p class={`show-text ${size}`}>
                  {words.map((word, i) => (
                    <span key={i}>
                      <span class={`ink ${isArabic(word) ? 'from-right' : ''}`} style={{ animationDelay: `${WRITES + i * PER_WORD}s` }}>
                        {word}
                      </span>{' '}
                    </span>
                  ))}
                </p>
                {card.from && (
                  <p class="show-from">
                    <span class={`ink ${lang === 'ar' ? 'from-right' : ''}`} style={{ animationDelay: `${signs}s` }}>
                      {say(lang, 'by', { name: card.from })}
                    </span>
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
