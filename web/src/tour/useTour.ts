import { useEffect, useRef } from 'preact/hooks';
import type { Lang } from '../lib/lang.ts';
import type { TourDefinition } from './site-tour.d.ts';

type Options = {
  /** Keep this a constant outside the component. A new list restarts the tour. */
  tours: TourDefinition[];
  lang: Lang;
  /** Opens once by itself, on a person's first visit. */
  autoStart?: string;
  /** Wait for a quiet moment before loading, so the page itself comes first on weak internet. */
  lazy?: boolean;
};

/** Connects the tour to a page. Any button with data-tour-start opens it. */
export const useTour = ({ tours, lang, autoStart, lazy = false }: Options): void => {
  const now = useRef(lang);
  now.current = lang;

  useEffect(() => {
    let gone = false;
    let timer = 0;
    const load = async () => {
      const loaded = await import('./site-tour.js').then(() => true, () => false);
      if (gone) return;
      if (!loaded) {
        // The internet dropped at the wrong moment. The page works without the tour, so there is no hurry.
        timer = window.setTimeout(load, 10_000);
        return;
      }
      window.SiteTour.init({
        tours,
        lang: () => now.current,
        launcher: false,
        autoStart,
        // Off by default: a laptop at a party may be plugged into the speakers.
        voice: { default: 'off' },
        theme: { mode: 'dark', accent: '#17c3b2', onAccent: '#2a0612', surface: '#571230', text: '#ffeedb', muted: '#e7b9bd', soft: '#7c2a49', radius: '20px' },
        strings: { ar: { menuTitle: 'شو بدك تعرف؟', next: 'التالي', finish: 'فهمت', progress: '{i} من {n}' }, en: { finish: 'Got it' } },
      });
    };
    timer = window.setTimeout(load, lazy ? 1500 : 0);
    return () => {
      gone = true;
      clearTimeout(timer);
      window.SiteTour?.destroy();
    };
  }, [tours, autoStart, lazy]);

  useEffect(() => window.SiteTour?.refresh(), [lang]);
};
