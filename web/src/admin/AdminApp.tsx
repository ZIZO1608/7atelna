import { useCallback, useEffect, useState } from 'preact/hooks';
import type { AdminInfo } from '../../../shared/types.ts';
import { call, Failure } from '../lib/api.ts';
import { useNote } from '../lib/hooks.ts';
import { useLang } from '../lib/lang.ts';
import { useWhere } from '../lib/where.ts';
import { useTour } from '../tour/useTour.ts';
import { Icon } from '../ui/Icon.tsx';
import { Brand, NoteBar } from '../ui/parts.tsx';
import { NewParty } from './NewParty.tsx';
import { PartyCard } from './PartyCard.tsx';
import { adminTours } from './tours.ts';
import '../styles/guest.css';
import '../styles/admin.css';

const REFRESH_MS = 15_000;

export const AdminApp = () => {
  const { lang, t, flip } = useLang();
  const { note, show, hide } = useNote();
  const where = useWhere();
  const [info, setInfo] = useState<AdminInfo | 'locked' | null>(null);
  const [opened, setOpened] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const fresh = await call<AdminInfo>('GET', '/api/admin/parties');
      setInfo(fresh);
      // With one party there is nothing to choose from, so it is already open.
      setOpened((now) => now ?? (fresh.parties.length === 1 ? (fresh.parties[0]?.id ?? null) : null));
    } catch (error) {
      if (error instanceof Failure && error.code === 'login') setInfo('locked');
      else show(t('failed'), 'bad');
    }
  }, [show, t]);
  useEffect(() => void load(), []);

  // Guests keep coming and the DJ changes things too, so an open page follows along. A miss is no news: the next one may work.
  const signedIn = info !== null && info !== 'locked';
  useEffect(() => {
    if (!signedIn) return;
    // An answer that was still on its way when the owner signed out must not bring the page back.
    let gone = false;
    const follow = (fresh: AdminInfo) => void (gone || setInfo(fresh));
    const refresh = () => void (document.hidden || call<AdminInfo>('GET', '/api/admin/parties').then(follow, () => undefined));
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      gone = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [signedIn]);
  useTour({ tours: adminTours, lang });

  if (info === null) return <main class="door" aria-busy="true" />;
  if (info === 'locked') return <Login t={t} onIn={load} />;

  return (
    <div class="admin">
      <header class="admin-head">
        <Brand t={t} />
        <button type="button" class="icon-btn" aria-label={t('help')} title={t('help')} data-tour-start="admin">
          <Icon name="help" />
        </button>
        <button type="button" class="lang-btn" lang={lang === 'ar' ? 'en' : 'ar'} onClick={flip}>
          {t('otherLang')}
        </button>
        <button type="button" class="lang-btn" onClick={() => void call('POST', '/api/admin/logout', {}).then(load)}>
          {t('signOut')}
        </button>
      </header>
      <main>
        <NewParty base={where.base} t={t} onMade={(id) => (setOpened(id), void load())} onFail={() => show(t('failed'), 'bad')} />
        <section>
          <h1>{t('adminTitle')}</h1>
          {info.parties.length === 0 && <p class="hint">{t('noParties')}</p>}
          {info.parties.map((party) => (
            <PartyCard
              lang={lang}
              key={party.id}
              party={party}
              where={where}
              t={t}
              open={opened === party.id}
              onToggle={() => setOpened(opened === party.id ? null : party.id)}
              onChanged={load}
              onTell={(text, tone = 'good') => show(text, tone)}
            />
          ))}
        </section>
      </main>
      <NoteBar note={note} onClose={hide} t={t} />
    </div>
  );
};

const Login = ({ t, onIn }: { t: ReturnType<typeof useLang>['t']; onIn: () => Promise<void> }) => {
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  return (
    <main class="door">
      <Brand t={t} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          call('POST', '/api/admin/login', { password }).then(onIn, (error: unknown) =>
            setProblem(t(error instanceof Failure && error.code === 'login' ? 'wrongPassword' : error instanceof Failure && error.code === 'too-fast' ? 'tooFast' : 'failed')),
          );
        }}
      >
        <label class="field">
          <span>{t('password')}</span>
          <input class="input" type="password" dir="ltr" autocomplete="current-password" value={password} onInput={(e) => setPassword(e.currentTarget.value)} />
        </label>
        <p class="hint" role="alert">
          {problem}
        </p>
        <button class="btn btn-main btn-wide">{t('signIn')}</button>
      </form>
    </main>
  );
};
