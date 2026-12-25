import { useState } from 'preact/hooks';
import { LIMITS } from '../../../shared/types.ts';
import { call } from '../lib/api.ts';
import type { Say } from '../lib/lang.ts';
import { badEnd, dayFromNow, fromLocalInput, morningAfter, toLocalInput } from './time.ts';

/**
 * Asks for the night, and not only for the end: a party is often made days ahead, and an end time that is already
 * filled in looks right until the guests stand in front of a QR that stopped working that morning.
 */
export const NewParty = ({ t, onMade, onFail }: { t: Say; onMade: (id: number) => void; onFail: () => void }) => {
  const [name, setName] = useState('');
  const [night, setNight] = useState('');
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const problem = endsAt === null ? null : badEnd(endsAt);

  const choose = (day: string) => {
    setNight(day);
    setEndsAt(morningAfter(day));
  };
  const create = async () => {
    setBusy(true);
    try {
      const { id } = await call<{ id: number }>('POST', '/api/admin/parties', { name, endsAt });
      setName('');
      choose('');
      onMade(id);
    } catch {
      onFail();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      class="panel"
      data-tour="new-party"
      onSubmit={(event) => {
        event.preventDefault();
        void create();
      }}
    >
      <h2>{t('newParty')}</h2>
      <label class="field">
        <span>{t('partyName')}</span>
        <input class="input" required maxLength={LIMITS.partyName} dir={name ? 'auto' : undefined} placeholder={t('partyNameHint')} value={name} onInput={(e) => setName(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span>{t('whichNight')}</span>
        {/* From yesterday on: after midnight, tonight's party is still last night's. */}
        <input class="input" type="date" required min={dayFromNow(-1)} max={dayFromNow(LIMITS.partyDays - 2)} value={night} onInput={(e) => choose(e.currentTarget.value)} />
      </label>
      {endsAt !== null && (
        <label class="field">
          <span>{t('endsAt')}</span>
          <input class="input" type="datetime-local" required value={toLocalInput(endsAt)} onInput={(e) => setEndsAt(fromLocalInput(e.currentTarget.value) ?? endsAt)} />
          <small class={problem ? 'hint hint-warn' : 'hint'} role="status">
            {t(problem ?? 'endsHint')}
          </small>
        </label>
      )}
      <button class="btn btn-main btn-wide" disabled={busy || problem !== null || !name.trim()}>
        {t('create')}
      </button>
    </form>
  );
};
