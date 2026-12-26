import { useEffect, useRef } from 'preact/hooks';
import type { Saying } from '../../../shared/types.ts';
import type { Say } from '../lib/lang.ts';
import { Qr } from './Qr.tsx';
import '../styles/say.css';

const STAYS_MS = 11_000;
const LEAVES_MS = 700;
export const SAY_TAPE: Record<Saying['kind'], number> = { 'last-requests': 5, cake: 1, dance: 6, photo: 0, thanks: 2, own: 3 };
export const wordsOf = ({ kind, text }: Saying, t: Say): string => (kind === 'own' ? text : t(`say-${kind}`));

/** The DJ's words across the whole wall, with strips of tape running past above and below. */
export const SayShow = ({ say, guestLink, t, onDone }: { say: Saying; guestLink: string; t: Say; onDone: () => void }) => {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timer = setTimeout(() => done.current(), STAYS_MS + LEAVES_MS);
    return () => clearTimeout(timer);
  }, []);

  const words = wordsOf(say, t);
  // The QR takes a third of the wall.
  const hasQr = say.kind === 'last-requests';
  const size = words.length <= 12 && !hasQr ? 'short' : words.length <= 26 ? 'middle' : 'long';
  // Repeated until even a short word fills the strip twice.
  const run = Array.from({ length: Math.max(4, Math.ceil(120 / words.length)) }, () => words);
  const strip = (class_: string) => (
    <div class={`say-strip ${class_}`} aria-hidden="true">
      {[0, 1].map((half) => (
        <span key={half}>
          {run.map((one, i) => (
            <bdi key={i}>{one}</bdi>
          ))}
        </span>
      ))}
    </div>
  );
  return (
    <div class="say" data-tape={SAY_TAPE[say.kind]} role="status" style={{ '--stays': `${STAYS_MS}ms`, '--leaves': `${LEAVES_MS}ms` }}>
      {strip('say-top')}
      <div class={`say-words ${size}`}>
        <h2 dir="auto">{words}</h2>
        {hasQr && <Qr text={guestLink} label={t('scan')} />}
      </div>
      {strip('say-foot')}
    </div>
  );
};
