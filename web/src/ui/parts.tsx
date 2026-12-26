import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Song } from '../../../shared/types.ts';
import { smallCover } from '../lib/format.ts';
import type { Note } from '../lib/hooks.ts';
import type { Say } from '../lib/lang.ts';
import { Icon } from './Icon.tsx';
import { Logo } from './Logo.tsx';
import '../styles/parts.css';

/** The name of the app, as its logo. Give it `playing` where people can hear the song: the reel turns with it. */
export const Brand = ({ t, playing = false }: { t: Say; playing?: boolean }) => (
  <span class="brand">
    <Logo name={t('brand')} playing={playing} />
  </span>
);

const TEETH = [0, 60, 120, 180, 240, 300];

type CoverProps = {
  song: Pick<Song, 'cover'> & { color?: number };
  size?: number;
  /** Turns while the song is on. */
  spin?: boolean;
};

/** A round tape: a rim in the song's colour, its cover inside, and the toothed hub of a cassette in the middle. Without a cover you see the tape itself. */
export const Cover = ({ song, size = 48, spin = false }: CoverProps) => (
  <span class={`cover ${spin ? 'turning' : ''}`} data-tape={song.color} style={{ width: size, height: size }}>
    {song.cover ? (
      <img src={smallCover(song.cover)} alt="" width={size} height={size} loading="lazy" onError={(e) => (e.currentTarget.style.display = 'none')} />
    ) : null}
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="11" fill="var(--cream)" />
      <circle cx="32" cy="32" r="7" fill="var(--ink)" />
      {TEETH.map((angle) => (
        <rect key={angle} x="30.7" y="24.7" width="2.6" height="4" rx="0.5" fill="var(--cream)" transform={`rotate(${angle} 32 32)`} />
      ))}
    </svg>
  </span>
);

/** An address without the https part. When it does not fit on one line it breaks after a slash, never inside the code. */
export const Address = ({ link }: { link: string }) => (
  <>
    {link
      .replace(/^https?:\/\//, '')
      .match(/[^/]+\/?/g)
      ?.map((part, i) => (
        <span key={i} class="address">
          {part}
        </span>
      ))}
  </>
);

export const NoteBar = ({ note, onClose, t }: { note: Note | null; onClose: () => void; t: Say }) => (
  <div class="note-dock" aria-live="polite">
    {note && (
      <div class={`note note-${note.tone}`} key={note.id}>
        {note.tone === 'good' && <Icon name="check" size={20} />}
        <span>{note.text}</span>
        {note.action ? (
          <button
            type="button"
            class="note-act"
            onClick={() => {
              note.action?.run();
              onClose();
            }}
          >
            {note.action.label}
          </button>
        ) : (
          <button type="button" class="note-x" aria-label={t('close')} onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        )}
      </div>
    )}
  </div>
);

type SheetProps = { title: string; onClose: () => void; children: ComponentChildren; t: Say };

/** A panel over the page. Escape, the cross and a tap outside all close it, and focus returns to where it was. */
export const Sheet = ({ title, onClose, children, t }: SheetProps) => {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close.current();
      }
      if (event.key !== 'Tab' || !box.current) return;
      const stops = [...box.current.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea')].filter((el) => !el.hasAttribute('disabled'));
      const [first, last] = [stops[0], stops[stops.length - 1]];
      const leaving = event.shiftKey ? document.activeElement === first || document.activeElement === box.current : document.activeElement === last;
      if (!leaving) return;
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    };
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      before?.focus?.();
    };
  }, []);

  return (
    <div class="sheet-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title} ref={box} tabIndex={-1}>
        <div class="sheet-head">
          <h2>{title}</h2>
          <button type="button" class="icon-btn" aria-label={t('close')} onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <div class="sheet-body">{children}</div>
      </div>
    </div>
  );
};
