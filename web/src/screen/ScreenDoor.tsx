import { useEffect, useState } from 'preact/hooks';
import { call, Failure, type ScreenApi } from '../lib/api.ts';
import { useLang } from '../lib/lang.ts';
import { useWhere } from '../lib/where.ts';
import { ScreenApp } from './ScreenApp.tsx';
import '../styles/guest.css';

export const ScreenDoor = ({ code, api }: { code: string; api: ScreenApi }) => {
  const language = useLang();
  const { base } = useWhere();
  const [missing, setMissing] = useState(false);

  // A wrong code is worth saying out loud. A missing connection is not, because the live line keeps trying.
  useEffect(() => {
    call('GET', `/api/p/${encodeURIComponent(code)}/exists`).catch((error: unknown) => setMissing(error instanceof Failure && error.code === 'not-found'));
  }, [code]);

  if (missing) {
    return (
      <main class="door">
        <h1>{language.t('notFound')}</h1>
        <p>{language.t('notFoundText')}</p>
      </main>
    );
  }
  return <ScreenApp api={api} guestLink={`${base}/${code}`} language={language} />;
};
