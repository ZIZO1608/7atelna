import type { ComponentChildren } from 'preact';
import { LIMITS, type Sponsor } from '../../../shared/types.ts';
import type { Say } from '../lib/lang.ts';
import { Icon } from '../ui/Icon.tsx';

export type Extras = { battles: boolean; recap: boolean; sponsors: Sponsor[] };

type Props = { value: Extras; onChange: (some: Partial<Extras>) => void; t: Say; children?: ComponentChildren };

/** What the owner ticks for this party, and who pays for it. */
export const PartyExtras = ({ value, onChange, t, children }: Props) => {
  const { battles, recap, sponsors } = value;
  const change = (at: number, some: Partial<Sponsor>) => onChange({ sponsors: sponsors.map((one, i) => (i === at ? { ...one, ...some } : one)) });
  const text = (label: string, words: string, write: (words: string) => void, max: number, ltr = false) => (
    <label class="field">
      <span>{label}</span>
      <input class="input" maxLength={max} dir={ltr ? 'ltr' : words ? 'auto' : undefined} inputMode={ltr ? 'url' : undefined} value={words} onInput={(e) => write(e.currentTarget.value)} />
    </label>
  );
  return (
    <>
      <fieldset class="extras">
        <legend>{t('extras')}</legend>
        <Tick on={battles} title={t('tickBattles')} text={t('tickBattlesText')} onFlip={(on) => onChange({ battles: on })} />
        <Tick on={recap} title={t('tickRecap')} text={t('tickRecapText')} onFlip={(on) => onChange({ recap: on })} />
        {children}
      </fieldset>
      <fieldset>
        <legend>{t('sponsors')}</legend>
        <p class="hint">{t('sponsorText')}</p>
        {sponsors.map((sponsor, i) => (
          <div key={i} class="sponsor-edit">
            <div class="sponsor-head">
              <b dir="auto">{sponsor.name || t('sponsorNumber', { n: i + 1 })}</b>
              <button type="button" class="icon-btn" aria-label={t('sponsorRemove', { name: sponsor.name || t('sponsorNumber', { n: i + 1 }) })} onClick={() => onChange({ sponsors: sponsors.filter((_, at) => at !== i) })}>
                <Icon name="trash" />
              </button>
            </div>
            {text(t('sponsorName'), sponsor.name, (name) => change(i, { name }), LIMITS.sponsorName)}
            {text(t('sponsorLine'), sponsor.line, (line) => change(i, { line }), LIMITS.sponsorLine)}
            {text(t('sponsorUrl'), sponsor.url, (url) => change(i, { url }), LIMITS.sponsorUrl, true)}
          </div>
        ))}
        {sponsors.length < LIMITS.sponsors && (
          <button type="button" class="btn" onClick={() => onChange({ sponsors: [...sponsors, { name: '', line: '', url: '' }] })}>
            <Icon name="plus" />
            {t('sponsorAdd')}
          </button>
        )}
      </fieldset>
    </>
  );
};

export const Tick = ({ on, title, text, onFlip }: { on: boolean; title: string; text: string; onFlip: (on: boolean) => void }) => (
  <label class="tick">
    <input type="checkbox" checked={on} onChange={(e) => onFlip(e.currentTarget.checked)} />
    <span>
      <b>{title}</b>
      <small>{text}</small>
    </span>
  </label>
);
