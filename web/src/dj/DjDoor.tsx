import { useEffect, useMemo, useState } from 'preact/hooks';
import { call, Failure, type DjApi } from '../lib/api.ts';
import { useLang } from '../lib/lang.ts';
import { useWhere } from '../lib/where.ts';
import { Brand } from '../ui/parts.tsx';
import { DjApp } from './DjApp.tsx';
import '../styles/guest.css';
import '../styles/dj.css';

type State = 'looking' | 'in' | 'locked' | 'missing' | 'offline';
const RETRY_MS = 4000;

/** Lets the DJ in with the key at the end of the link. After that a cookie remembers this laptop. */
export const DjDoor = ({ code, api }: { code: string; api: DjApi }) => {
  const language = useLang();
  const { t } = language;
  const [state, setState] = useState<State>('looking');
  const { base } = useWhere();

  const enter = async () => {
    const at = `/api/dj/${encodeURIComponent(code)}`;
    // The key sits after the #, a part of the address browsers never send to servers or write in their logs.
    const key = new URLSearchParams(location.hash.slice(1)).get('k');
    try {
      await (key ? call('POST', `${at}/login`, { key }) : call('GET', at));
      setState('in');
    } catch (error) {
      const reason = error instanceof Failure ? error.code : 'offline';
      if (reason === 'login') setState('locked');
      else if (reason === 'not-found') setState('missing');
      // A DJ who is in keeps the list during a short cut. The page itself says that it is trying again.
      else setState((now) => (now === 'in' ? now : 'offline'));
    }
  };
  useEffect(() => {
    void enter();
    // Pasting the full link where the page is already open changes only the part after the #, and loads nothing.
    const again = () => void enter();
    window.addEventListener('hashchange', again);
    return () => window.removeEventListener('hashchange', again);
  }, []);
  // The page says it is trying again, so it does.
  useEffect(() => {
    if (state !== 'offline') return;
    const timer = setInterval(() => void enter(), RETRY_MS);
    return () => clearInterval(timer);
  }, [state]);

  /** A dropped line can also mean that a new DJ link was made. Then the page must say so, not "trying again" all night. */
  const watched = useMemo<DjApi>(
    () => ({
      ...api,
      connect: (on) =>
        api.connect({
          message: on.message,
          up: (up) => {
            on.up(up);
            if (!up) void enter();
          },
        }),
    }),
    [api],
  );

  if (state === 'in') return <DjApp api={watched} guestLink={`${base}/${code}`} language={language} />;
  if (state === 'looking') return <main class="door" aria-busy="true" />;
  return (
    <main class="door">
      <Brand t={t} />
      <h1>{t(state === 'locked' ? 'djLink' : state === 'missing' ? 'notFound' : 'offline')}</h1>
      <p>{t(state === 'locked' ? 'djLinkText' : state === 'missing' ? 'notFoundText' : 'failed')}</p>
      {state === 'offline' && (
        <button type="button" class="btn btn-main" onClick={() => (setState('looking'), void enter())}>
          {t('tryAgain')}
        </button>
      )}
    </main>
  );
};
