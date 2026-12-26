import { useState } from 'preact/hooks';
import { LIMITS } from '../../../shared/types.ts';
import { call, Failure } from '../lib/api.ts';
import type { Say } from '../lib/lang.ts';
import { PartyExtras, Tick, type Extras } from './PartyExtras.tsx';
import { badEnd, dayFromNow, fromLocalInput, midnightAfter, morningAfter, toLocalInput } from './time.ts';

const NO_EXTRAS: Extras = { battles: false, recap: false, sponsors: [] };

/**
 * Asks for the night, and not only for the end: a party is often made days ahead, and an end time that is already
 * filled in looks right until the guests stand in front of a QR that stopped working that morning.
 */
export const NewParty = ({ base, t, onMade, onFail }: { base: string; t: Say; onMade: (id: number) => void; onFail: () => void }) => {
  const [name, setName] = useState('');
  const [night, setNight] = useState('');
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [code, setCode] = useState('');
  const [codeProblem, setCodeProblem] = useState<'codeTaken' | 'codeBad' | null>(null);
  const [extras, setExtras] = useState(NO_EXTRAS);
  const [midnight, setMidnight] = useState(true);
  const [busy, setBusy] = useState(false);
  const problem = endsAt === null ? null : badEnd(endsAt);

  const newYear = night.endsWith('-12-31') ? midnightAfter(night) : null;

  const choose = (day: string) => {
    setNight(day);
    setEndsAt(morningAfter(day));
  };
  const create = async () => {
    setBusy(true);
    try {
      const { id } = await call<{ id: number }>('POST', '/api/admin/parties', {
        name,
        endsAt,
        ...extras,
        ...(code && { code }),
        ...(midnight && newYear && newYear > Date.now() && { countdown: { at: newYear, kind: 'newyear', text: '' } }),
      });
      setName('');
      setCode('');
      setExtras(NO_EXTRAS);
      choose('');
      onMade(id);
    } catch (error) {
      const refusal = error instanceof Failure ? error.code : null;
      if (refusal === 'code-taken') setCodeProblem('codeTaken');
      else if (refusal === 'bad-code') setCodeProblem('codeBad');
      else onFail();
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
      <label class="field">
        <span>{t('partyCodeOwn')}</span>
        <input
          class="input"
          dir="ltr"
          autocapitalize="characters"
          autocomplete="off"
          spellcheck={false}
          maxLength={LIMITS.codeMax}
          placeholder="NYE2027"
          value={code}
          onInput={(e) => {
            setCodeProblem(null);
            setCode(e.currentTarget.value.replace(/\s+/g, '-'));
          }}
        />
        <small class={codeProblem ? 'hint hint-warn' : 'hint'} role="status">
          {codeProblem ? t(codeProblem) : code ? <>{t('partyCodeLink')} <bdi dir="ltr">{`${base.replace(/^https?:\/\//, '')}/${code}`}</bdi></> : t('partyCodeHint')}
        </small>
      </label>
      <PartyExtras value={extras} onChange={(some) => setExtras({ ...extras, ...some })} t={t}>
        {newYear && <Tick on={midnight} title={t('tickMidnight')} text={t('tickMidnightText')} onFlip={setMidnight} />}
      </PartyExtras>
      <button class="btn btn-main btn-wide" disabled={busy || problem !== null || !name.trim()}>
        {t('create')}
      </button>
    </form>
  );
};
