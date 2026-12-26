import { useEffect, useRef, useState } from 'preact/hooks';
import type { Party, Song } from '../../../shared/types.ts';
import type { Lang, Say } from '../lib/lang.ts';
import { recall } from '../lib/store.ts';
import { drawStory } from '../lib/story.ts';
import { Icon } from '../ui/Icon.tsx';
import { Tape, TapeWords } from '../ui/Tape.tsx';

type Props = { song: Song; party: Party; t: Say; lang: Lang; site: string; onClose: () => void; onTell: (text: string) => void };

/** Closing the share panel is a choice, not a failure. */
const closedByGuest = (error: unknown): boolean => error instanceof DOMException && error.name === 'AbortError';

/** Fills the phone when the DJ plays this guest's song, and offers a picture for their story. */
export const MyMoment = ({ song, party, t, lang, site, onClose, onTell }: Props) => {
  const [busy, setBusy] = useState(false);
  // Someone who danced through it can still share it later.
  const title = t(song.status === 'playing' ? 'myMoment' : 'storyLine');
  /** The finished picture, when this browser has no share panel to hand it to. */
  const [picture, setPicture] = useState<string | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  useEffect(() => () => void (picture && URL.revokeObjectURL(picture)), [picture]);

  const share = async () => {
    setBusy(true);
    try {
      const drawn = await drawStory({ song, party: party.name, from: recall('name') ?? '', line: t('storyLine'), brand: t('brand'), site, rtl: lang === 'ar' });
      const file = new File([drawn], 'hattelna.png', { type: 'image/png' });
      const shared = navigator.canShare?.({ files: [file] }) && (await navigator.share({ files: [file] }).then(() => true, closedByGuest));
      // Browsers inside other apps can neither share nor save a file, so the picture itself goes on the page.
      if (!shared) setPicture(URL.createObjectURL(drawn));
    } catch {
      onTell(t('failed'));
    } finally {
      setBusy(false);
    }
  };

  if (picture) {
    return (
      <div class="moment" data-tape={song.color} role="dialog" aria-modal="true" aria-label={t('share')}>
        <img class="story" src={picture} alt={`${t('storyLine')}: ${song.title}`} />
        <p class="story-hint">{t('storyHold')}</p>
        <div class="moment-acts">
          <a class="btn btn-big btn-wide" href={picture} download="hattelna.png">
            <Icon name="download" />
            {t('storySave')}
          </a>
          <button type="button" class="btn btn-big btn-wide btn-ink" onClick={onClose}>
            {t('backToParty')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div class="moment" data-tape={song.color} role="dialog" aria-modal="true" aria-label={title}>
      <h2>{title}</h2>
      <Tape color={song.color} spin wind={0.35}>
        <TapeWords title={song.title} artist={song.artist} />
      </Tape>
      <div class="moment-acts">
        <button type="button" class="btn btn-big btn-wide" disabled={busy} onClick={share}>
          <Icon name="share" />
          {t('share')}
        </button>
        <button type="button" class="btn btn-big btn-wide btn-ink" ref={closeButton} onClick={onClose}>
          {t('backToParty')}
        </button>
      </div>
    </div>
  );
};
