import { isIphone, type PushState } from '../lib/phoneApp.ts';
import type { Say } from '../lib/lang.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/parts.tsx';

type Props = { canInstall: boolean; push: PushState; t: Say; onInstall: () => void; onPush: () => void };

/** Put the party on the home screen, and hear about your song with the page closed. */
export const AppDoor = ({ canInstall, push, t, onInstall, onPush }: Props) => {
  if (!canInstall && push === 'none') return null;
  return (
    <div class="app-door" data-tour="app">
      {push !== 'none' && (
        <button type="button" class={`btn ${push === 'on' ? 'on' : ''}`} aria-pressed={push === 'on'} aria-busy={push === 'waiting'} disabled={push === 'waiting'} onClick={onPush}>
          <Icon name={push === 'on' ? 'check' : 'bell'} />
          {t(push === 'on' ? 'notifyOn' : push === 'waiting' ? 'notifyWait' : 'notifyOff')}
        </button>
      )}
      {canInstall && (
        <button type="button" class="btn" onClick={onInstall}>
          <Icon name="phone" />
          {t('install')}
        </button>
      )}
    </div>
  );
};

/** Where the browser hides it. Pages may not press that button themselves on an iPhone. */
export const InstallSheet = ({ t, onClose }: { t: Say; onClose: () => void }) => {
  const steps = isIphone() ? (['installShare', 'installAdd', 'installOpen'] as const) : (['installMenu', 'installMenuAdd', 'installOpen'] as const);
  return (
    <Sheet title={t('installTitle')} onClose={onClose} t={t}>
      <img class="install-icon" src="/icon-192.png" alt="" width={72} height={72} />
      <ol class="install-steps">
        {steps.map((step, i) => (
          <li key={step}>
            <b>{i + 1}</b>
            <span>{t(step)}</span>
            {step === 'installShare' && <Icon name="share" size={26} />}
          </li>
        ))}
      </ol>
      {isIphone() && <p class="hint">{t('installWhy')}</p>}
      <p class="hint">{t('installInside')}</p>
    </Sheet>
  );
};
