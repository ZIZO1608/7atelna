import { useEffect, useRef, useState } from 'preact/hooks';
import type { Say } from '../lib/lang.ts';
import { Icon } from '../ui/Icon.tsx';

type Props = { draw: () => Promise<Blob>; file: string; tape: number; label: string; alt: string; t: Say; onClose: () => void; onFail: () => void };

/** A picture for a story: look at it, then share it or save it. */
export const StoryView = ({ draw, file, tape, label, alt, t, onClose, onFail }: Props) => {
  const [picture, setPicture] = useState<{ url: string; file: File } | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const on = useRef({ onClose, onFail });
  on.current = { onClose, onFail };

  useEffect(() => {
    let gone = false;
    let url = '';
    draw().then(
      (drawn) => {
        if (gone) return;
        url = URL.createObjectURL(drawn);
        setPicture({ url, file: new File([drawn], file, { type: 'image/png' }) });
      },
      () => {
        if (gone) return;
        on.current.onFail();
        on.current.onClose();
      },
    );
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
    // Drawn once. The party's numbers keep changing around it, the picture does not.
  }, []);

  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => event.key === 'Escape' && on.current.onClose();
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);

  const canShare = picture && navigator.canShare?.({ files: [picture.file] });
  const share = () => {
    // Closing the share panel is a choice. The picture is still here to save.
    if (picture) void navigator.share({ files: [picture.file] }).catch(() => undefined);
  };

  return (
    <div class="moment card-story" data-tape={tape} role="dialog" aria-modal="true" aria-label={label} aria-busy={!picture}>
      {picture ? <img class="story" src={picture.url} alt={alt} /> : <div class="story story-wait" />}
      <p class="story-hint">{t('storyHold')}</p>
      <div class="moment-acts">
        {canShare && (
          <button type="button" class="btn btn-big btn-wide" onClick={share}>
            <Icon name="share" />
            {t('share')}
          </button>
        )}
        <div class="card-acts">
          <a class="btn" href={picture?.url} download={file} aria-disabled={!picture}>
            <Icon name="download" />
            {t('storySave')}
          </a>
          <button type="button" class="btn btn-ink" ref={closeButton} onClick={onClose}>
            {t('close')}
          </button>
        </div>
      </div>
    </div>
  );
};
