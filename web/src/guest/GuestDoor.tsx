import { useEffect, useState } from 'preact/hooks';
import { Failure, type GuestApi } from '../lib/api.ts';
import { useLang } from '../lib/lang.ts';
import { Brand } from '../ui/parts.tsx';
import { GuestApp } from './GuestApp.tsx';
import '../styles/guest.css';

type State = 'looking' | 'in' | 'missing' | 'offline';
const RETRY_MS = 4000;

/** Finds the party behind the code, or helps when there is none. */
export const GuestDoor = ({ code, api }: { code: string; api: GuestApi | null }) => {
  const language = useLang();
  const { t } = language;
  const [state, setState] = useState<State>(api ? 'looking' : 'missing');
  const [typed, setTyped] = useState('');

  const look = () => {
    if (!api) return;
    api.hello().then(
      () => setState('in'),
      (error: unknown) => setState(error instanceof Failure && error.code === 'not-found' ? 'missing' : 'offline'),
    );
  };
  useEffect(look, [api]);
  // Nobody at a party keeps pressing a button until the Wi-Fi is back.
  useEffect(() => {
    if (state !== 'offline') return;
    const timer = setInterval(look, RETRY_MS);
    return () => clearInterval(timer);
  }, [state]);

  if (state === 'in' && api) return <GuestApp api={api} language={language} />;
  if (state === 'looking') return <main class="door" aria-busy="true" />;
  if (state === 'offline') {
    return (
      <main class="door">
        <Brand t={t} />
        <p>{t('failed')}</p>
        <button type="button" class="btn btn-main" onClick={() => (setState('looking'), look())}>
          {t('tryAgain')}
        </button>
      </main>
    );
  }
  return (
    <main class="door">
      <Brand t={t} />
      <h1>{t(code ? 'notFound' : 'tagline')}</h1>
      {code && <p>{t('notFoundText')}</p>}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (typed.trim()) location.assign(`/${encodeURIComponent(typed.trim())}`);
        }}
      >
        <label class="field">
          <span>{t('partyCode')}</span>
          <input class="input" dir="ltr" autocapitalize="characters" autocomplete="off" spellcheck={false} value={typed} onInput={(e) => setTyped(e.currentTarget.value)} />
        </label>
        <button class="btn btn-main btn-wide">{t('enter')}</button>
      </form>
    </main>
  );
};
