import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { LIMITS, type AdminParty, type Where } from '../../../shared/types.ts';
import { call } from '../lib/api.ts';
import { copyText } from '../lib/hooks.ts';
import { clock, day } from '../lib/format.ts';
import type { Lang, Say } from '../lib/lang.ts';
import { Icon } from '../ui/Icon.tsx';
import { Address, Sheet } from '../ui/parts.tsx';
import { Qr } from '../ui/Qr.tsx';
import { printPoster, savePicture } from './poster.ts';
import { badEnd, fromLocalInput, toLocalInput } from './time.ts';

type Props = {
  party: AdminParty;
  where: Where;
  lang: Lang;
  t: Say;
  open: boolean;
  onToggle: () => void;
  onChanged: () => Promise<void>;
  onTell: (text: string, tone?: 'good' | 'bad') => void;
};

type Question = { title: string; text: string; run: () => Promise<unknown> };

export const PartyCard = ({ party, where, lang, t, open, onToggle, onChanged, onTell }: Props) => {
  const [question, setQuestion] = useState<Question | null>(null);
  const at = `/api/admin/parties/${party.id}`;
  const links = {
    guests: `${where.base}/${party.code}`,
    dj: `${where.base}/dj/${party.code}#k=${party.djKey}`,
    screen: `${where.base}/screen/${party.code}`,
  };
  const copy = (link: string) => void copyText(link).then((done) => onTell(t(done ? 'linkCopied' : 'failed'), done ? 'good' : 'bad'));
  /** Says how it went, and answers whether it worked. */
  const change = (work: Promise<unknown>): Promise<boolean> =>
    work.then(onChanged).then(
      () => (onTell(t('saved')), true),
      () => (onTell(t('failed'), 'bad'), false),
    );
  // Opening from this very laptop must stay on localhost, where the browser allows saving into folders.
  const here = (link: string) => (where.local ? link.replace(where.base, location.origin) : link);

  return (
    <article class="panel party">
      <button type="button" class="party-head" aria-expanded={open} onClick={onToggle}>
        <b dir="auto">{party.name}</b>
        <span class={`tag ${party.ended ? '' : 'tag-good'}`}>{t(party.ended ? 'over' : 'live')}</span>
        <small>{t(party.ended ? 'endedOn' : 'endsOn', { day: day(party.endsAt, lang), time: clock(party.endsAt) })}</small>
        <small>{t('counts', { songs: party.songs, guests: party.guests })}</small>
        {party.filesMb > 0 && <small>{t('files', { n: party.filesMb })}</small>}
      </button>

      {open && (
        <div class="party-body">
          {where.local && (
            <p class="hint">
              {t('localOnly')} <bdi dir="ltr">{where.base}</bdi>
              <br />
              {t('keepOpen')}
            </p>
          )}
          <LinkBox title={t('forGuests')} text={t('forGuestsText')} warning={where.local ? t('posterLocal') : undefined} link={links.guests} here={here} tour="guests" t={t} onCopy={copy}>
            <button type="button" class="btn" data-tour="poster" onClick={() => printPoster({ name: party.name, link: links.guests, t })}>
              <Icon name="print" />
              {t('poster')}
            </button>
            <button type="button" class="btn" onClick={() => void savePicture(links.guests, party.code)}>
              <Icon name="download" />
              {t('saveQr')}
            </button>
          </LinkBox>
          <LinkBox title={t('forDj')} text={t('forDjText')} link={links.dj} here={here} tour="dj" t={t} onCopy={copy}>
            <button type="button" class="btn btn-quiet" onClick={() => setQuestion({ title: t('newDjLink'), text: t('newDjLinkAsk'), run: () => call('POST', `${at}/dj-key`, {}) })}>
              {t('newDjLink')}
            </button>
          </LinkBox>
          <LinkBox title={t('forScreen')} text={t('forScreenText')} link={links.screen} here={here} tour="screen" t={t} onCopy={copy} />

          <PartySettings party={party} t={t} onSave={(body) => change(call('PATCH', at, body))} />

          <div class="party-end">
            {!party.ended && (
              <button type="button" class="btn" onClick={() => setQuestion({ title: t('endParty'), text: t('endAsk'), run: () => call('POST', `${at}/end`, {}) })}>
                {t('endParty')}
              </button>
            )}
            <button type="button" class="btn btn-quiet" onClick={() => setQuestion({ title: t('remove'), text: t('removeAsk'), run: () => call('DELETE', at) })}>
              <Icon name="trash" />
              {t('remove')}
            </button>
          </div>
        </div>
      )}

      {question && (
        <Sheet title={question.title} onClose={() => setQuestion(null)} t={t}>
          <p>{question.text}</p>
          <div class="ask-yes">
            <button type="button" class="btn" onClick={() => setQuestion(null)}>
              {t('no')}
            </button>
            <button
              type="button"
              class="btn btn-warm"
              onClick={() => {
                void change(question.run());
                setQuestion(null);
              }}
            >
              {t('yes')}
            </button>
          </div>
        </Sheet>
      )}
    </article>
  );
};

type LinkBoxProps = { title: string; text: string; warning?: string | undefined; link: string; here: (link: string) => string; tour: string; t: Say; onCopy: (link: string) => void; children?: ComponentChildren };

const LinkBox = ({ title, text, warning, link, here, tour, t, onCopy, children }: LinkBoxProps) => (
  <section class="link-box" data-tour={`link-${tour}`}>
    {tour === 'guests' && <Qr text={link} label={title} />}
    <div>
      <h3>{title}</h3>
      <p class="hint">{text}</p>
      <bdi class="link" dir="ltr">
        <Address link={link.replace(/#k=.*/, '#…')} />
      </bdi>
      <div class="link-acts">
        <button type="button" class="btn btn-main" onClick={() => onCopy(link)}>
          <Icon name="copy" />
          {t('copyLink')}
        </button>
        <a class="btn" href={here(link)} target="_blank" rel="noopener">
          <Icon name="out" />
          {t('open')}
        </a>
        {children}
      </div>
      {warning && <p class="hint hint-warn">{warning}</p>}
    </div>
  </section>
);

type Sponsor = { sponsorName: string; sponsorLine: string; sponsorUrl: string };
type Settings = { name: string; endsAt: number; cooldownMin: number } & Sponsor;

const PartySettings = ({ party, t, onSave }: { party: AdminParty; t: Say; onSave: (changed: Partial<Settings>) => Promise<boolean> }) => {
  /** Only what the owner touched is kept and sent. The DJ may be changing the rest at the same time. */
  const [changed, setChanged] = useState<Partial<Settings>>({});
  const sponsor: Sponsor = { sponsorName: party.sponsor?.name ?? '', sponsorLine: party.sponsor?.line ?? '', sponsorUrl: party.sponsor?.url ?? '' };
  const now: Settings = { name: party.name, endsAt: party.endsAt, cooldownMin: party.cooldownMin, ...sponsor, ...changed };
  const set = (some: Partial<Settings>) => setChanged({ ...changed, ...some });
  // After midnight it is easy to set the hour and forget the date.
  const problem = changed.endsAt === undefined ? null : badEnd(changed.endsAt);
  // The three belong together: a new name must not appear above an old sponsor's link.
  const setSponsor = (some: Partial<Sponsor>) => set({ sponsorName: now.sponsorName, sponsorLine: now.sponsorLine, sponsorUrl: now.sponsorUrl, ...some });
  const text = (label: string, value: string, write: (value: string) => void, max: number, ltr = false) => (
    <label class="field">
      <span>{label}</span>
      <input class="input" maxLength={max} dir={ltr ? 'ltr' : value ? 'auto' : undefined} inputMode={ltr ? 'url' : undefined} value={value} onInput={(e) => write(e.currentTarget.value)} />
    </label>
  );
  return (
    <details class="party-settings" data-tour="settings">
      <summary>{t('settings')}</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void onSave(changed).then((done) => done && setChanged({}));
        }}
      >
        {text(t('partyName'), now.name, (name) => set({ name }), LIMITS.partyName)}
        <label class="field">
          <span>{t('endsAt')}</span>
          <input class="input" type="datetime-local" value={toLocalInput(now.endsAt)} onInput={(e) => set({ endsAt: fromLocalInput(e.currentTarget.value) ?? now.endsAt })} />
          {problem && (
            <small class="hint hint-warn" role="alert">
              {t(problem)}
            </small>
          )}
        </label>
        <label class="field">
          <span>{t('waitBetween')}</span>
          <select class="input" value={now.cooldownMin} onChange={(e) => set({ cooldownMin: Number(e.currentTarget.value) })}>
            {[...new Set([0, 2, 5, 10, 15, 20, 30, party.cooldownMin])].sort((a, b) => a - b).map((n) => (
              <option key={n} value={n}>
                {n ? t('minutes', { n }) : t('noWait')}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>{t('sponsor')}</legend>
          <p class="hint">{t('sponsorText')}</p>
          {text(t('sponsorName'), now.sponsorName, (sponsorName) => setSponsor({ sponsorName }), 40)}
          {text(t('sponsorLine'), now.sponsorLine, (sponsorLine) => setSponsor({ sponsorLine }), 80)}
          {text(t('sponsorUrl'), now.sponsorUrl, (sponsorUrl) => setSponsor({ sponsorUrl }), 300, true)}
        </fieldset>
        <button class="btn btn-main btn-wide" disabled={problem !== null}>
          {t('save')}
        </button>
      </form>
    </details>
  );
};
