import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { LIMITS, type Sponsor } from '../../../shared/types.ts';
import type { Say } from '../lib/lang.ts';
import { SponsorLogo } from '../ui/SponsorLogo.tsx';
import { sendLogo } from './logo.ts';
import { Icon } from '../ui/Icon.tsx';

export type Extras = { battles: boolean; recap: boolean; breaks: boolean; sponsors: Sponsor[] };

type Props = { value: Extras; onChange: (some: Partial<Extras>) => void; t: Say; children?: ComponentChildren };

/** What the owner ticks for this party, and who pays for it. */
export const PartyExtras = ({ value, onChange, t, children }: Props) => {
  const { battles, recap, breaks, sponsors } = value;
  // A logo arrives a moment after it was picked. It has to join what was typed since, not the list from back then.
  const latest = useRef(sponsors);
  latest.current = sponsors;
  const change = (at: number, some: Partial<Sponsor>) => {
    latest.current = latest.current.map((one, i) => (i === at ? { ...one, ...some } : one));
    onChange({ sponsors: latest.current });
  };
  const text = (label: string, words: string, write: (words: string) => void, max: number, { ltr = false, required = false } = {}) => (
    <label class="field">
      <span>{label}</span>
      <input class="input" required={required} maxLength={max} dir={ltr ? 'ltr' : words ? 'auto' : undefined} inputMode={ltr ? 'url' : undefined} value={words} onInput={(e) => write(e.currentTarget.value)} />
    </label>
  );
  return (
    <>
      <fieldset class="extras" data-tour="extras">
        <legend>{t('extras')}</legend>
        <Tick on={battles} title={t('tickBattles')} text={t('tickBattlesText')} onFlip={(on) => onChange({ battles: on })} />
        <Tick on={recap} title={t('tickRecap')} text={t('tickRecapText')} onFlip={(on) => onChange({ recap: on })} />
        <Tick on={breaks} title={t('tickBreaks')} text={t('tickBreaksText')} onFlip={(on) => onChange({ breaks: on })} />
        {children}
      </fieldset>
      <fieldset data-tour="sponsors">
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
            <LogoField logo={sponsor.logo} t={t} onChange={(logo) => change(i, { logo })} />
            {text(t('sponsorName'), sponsor.name, (name) => change(i, { name }), LIMITS.sponsorName, { required: Boolean(sponsor.logo || sponsor.line || sponsor.url) })}
            {text(t('sponsorLine'), sponsor.line, (line) => change(i, { line }), LIMITS.sponsorLine)}
            {text(t('sponsorUrl'), sponsor.url, (url) => change(i, { url }), LIMITS.sponsorUrl, { ltr: true })}
          </div>
        ))}
        {sponsors.length < LIMITS.sponsors && (
          <button type="button" class="btn" onClick={() => onChange({ sponsors: [...sponsors, { name: '', line: '', url: '', logo: '' }] })}>
            <Icon name="plus" />
            {t('sponsorAdd')}
          </button>
        )}
      </fieldset>
    </>
  );
};

const LogoField = ({ logo, t, onChange }: { logo: string; t: Say; onChange: (logo: string) => void }) => {
  const [state, setState] = useState<'ready' | 'busy' | 'bad'>('ready');
  const send = async (file: File) => {
    setState('busy');
    try {
      onChange(await sendLogo(file));
      setState('ready');
    } catch {
      setState('bad');
    }
  };
  return (
    <div class="logo-edit">
      {logo && <SponsorLogo logo={logo} />}
      <label class="btn" aria-busy={state === 'busy'}>
        <Icon name="picture" />
        {t(state === 'busy' ? 'notifyWait' : logo ? 'sponsorLogoChange' : 'sponsorLogoAdd')}
        <input
          type="file"
          accept="image/*"
          // The form waits for the logo.
          ref={(input) => input?.setCustomValidity(state === 'busy' ? t('notifyWait') : '')}
          onClick={(event) => state === 'busy' && event.preventDefault()}
          onChange={(event) => {
            const [file] = event.currentTarget.files ?? [];
            // Emptied, so the same picture can be chosen again.
            event.currentTarget.value = '';
            if (file) void send(file);
          }}
        />
      </label>
      {logo && (
        <button type="button" class="icon-btn" aria-label={t('sponsorLogoDrop')} title={t('sponsorLogoDrop')} onClick={() => onChange('')}>
          <Icon name="close" />
        </button>
      )}
      {state === 'bad' && (
        <small class="hint hint-warn" role="alert">
          {t('sponsorLogoBad')}
        </small>
      )}
    </div>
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
