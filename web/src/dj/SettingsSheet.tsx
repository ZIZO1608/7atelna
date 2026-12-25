import type { Party } from '../../../shared/types.ts';
import type { DjApi } from '../lib/api.ts';
import { copyText } from '../lib/hooks.ts';
import type { Say } from '../lib/lang.ts';
import { Icon } from '../ui/Icon.tsx';
import { Address, Sheet } from '../ui/parts.tsx';
import { Qr } from '../ui/Qr.tsx';

const WAITS = [0, 2, 5, 10, 15, 20, 30];

type Props = { party: Party; guestLink: string; t: Say; api: DjApi; onClose: () => void; onFail: () => void; onTell: (text: string, tone?: 'good') => void };

export const SettingsSheet = ({ party, guestLink, t, api, onClose, onFail, onTell }: Props) => (
  <Sheet title={t('settings')} onClose={onClose} t={t}>
    <label class="field">
      <span>{t('waitBetween')}</span>
      <select class="input" value={party.cooldownMin} onChange={(e) => void api.settings({ cooldownMin: Number(e.currentTarget.value) }).catch(onFail)}>
        {[...new Set([...WAITS, party.cooldownMin])].sort((a, b) => a - b).map((n) => (
          <option key={n} value={n}>
            {n ? t('minutes', { n }) : t('noWait')}
          </option>
        ))}
      </select>
    </label>
    <div class="dj-qr">
      <Qr text={guestLink} label={t('scan')} />
      <div>
        <b>{t('scan')}</b>
        <span class="hint" dir="ltr">
          <Address link={guestLink} />
        </span>
        <button type="button" class="btn" onClick={() => void copyText(guestLink).then((done) => (done ? onTell(t('linkCopied'), 'good') : onFail()))}>
          <Icon name="copy" />
          {t('copyLink')}
        </button>
      </div>
    </div>
    <div class="dj-keys">
      <b>{t('keys')}</b>
      <dl>
        {(
          [
            ['↑ ↓', t('keyMove')],
            ['C', t('copy')],
            ['N', t('toNext')],
            ['P', t('markPlaying')],
            ['L', t('listen')],
            ['X', t('skip')],
            ['Z', t('undo')],
          ] as const
        ).map(([key, what]) => (
          <div key={key}>
            <dt dir="ltr">
              <kbd>{key}</kbd>
            </dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
    </div>
  </Sheet>
);
