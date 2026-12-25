import { useEffect, useRef, useState } from 'preact/hooks';
import { LIMITS, TAPE_COLORS, type AskResult, type Track } from '../../../shared/types.ts';
import { saysNothing, titleFromFileName } from '../../../shared/text.ts';
import type { GuestApi } from '../lib/api.ts';
import { length } from '../lib/format.ts';
import type { Say } from '../lib/lang.ts';
import { recall, remember } from '../lib/store.ts';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { Cover } from '../ui/parts.tsx';
import { Tape, TapeWords } from '../ui/Tape.tsx';

type Draft =
  /** Still writing or searching. */
  | { step: 'write' }
  /** A song from the results, or from a link we could read. */
  | { step: 'song'; track: Track; link?: string }
  /** The guest names it: a file, a link we could not read, or words sent as typed. */
  | { step: 'name'; title: string; suggested: string; link?: string; file?: File };

type Search = { state: 'idle' | 'busy' | 'done' | 'down'; tracks: Track[] };

type Props = {
  api: GuestApi;
  t: Say;
  maxUploadMb: number;
  /** Shown above the send button while this guest has to wait for a turn. */
  waitText: string | null;
  onSent: (result: AskResult) => void;
  onFail: (error: unknown) => void;
  onTell: (text: string) => void;
};

/** The address of one page. A site's name alone, or half of it, is not a song yet. */
const LOOKS_LIKE_LINK = /https?:\/\/[^\s/]+\.[^\s/]+\/\S|(?:^|\s)(?:www\.|m\.|music\.|open\.|play\.|on\.)?(?:youtube|youtu|spotify|anghami|soundcloud|deezer|apple)\.\w+\/\S/i;
const BEGINS_LIKE_LINK = /(?:^|\s)(?:https?:|www\.)/i;
/** Fingers add a letter at a time. More than this at once was pasted. */
const TYPED_AT_ONCE = 3;
const LEAVE_MS = 520;
/** Longer than the time between two letters, so a word is looked up once. At 280 a full dance floor asked more than the song sites allow. */
const PAUSE_MS = 500;
/** A search that failed often works a moment later, so it is tried again by itself. */
const AGAIN_MS = 4000;
const TRIES = 4;

const nextColor = (color: number): number => (color + 3) % TAPE_COLORS;

export const Composer = ({ api, t, maxUploadMb, waitText, onSent, onFail, onTell }: Props) => {
  const [draft, setDraft] = useState<Draft>({ step: 'write' });
  const [text, setText] = useState('');
  const [search, setSearch] = useState<Search>({ state: 'idle', tracks: [] });
  /** The link the server is reading right now. */
  const [link, setLink] = useState<string | null>(null);
  const [pasteHelp, setPasteHelp] = useState(false);
  const [color, setColor] = useState(() => Math.floor(Math.random() * TAPE_COLORS));
  const [name, setName] = useState(() => recall('name') ?? '');
  const [note, setNote] = useState('');
  /** Null when idle, otherwise how much of the file has gone out. 1 while the server thinks. */
  const [sending, setSending] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const stop = useRef(new AbortController());

  const query = text.trim();
  const isLink = LOOKS_LIKE_LINK.test(query);
  const searchable = query.length >= 2 && !isLink && !BEGINS_LIKE_LINK.test(query);
  const reading = link !== null && draft.step === 'write';

  useEffect(() => {
    if (draft.step !== 'write' || !searchable) {
      setSearch({ state: 'idle', tracks: [] });
      return;
    }
    const abort = new AbortController();
    setSearch((now) => ({ state: 'busy', tracks: now.tracks }));
    let timer = 0;
    const look = async (tries: number) => {
      const { tracks, down } = await api.search(query, abort.signal).catch(() => ({ tracks: [], down: true }));
      if (abort.signal.aborted) return;
      setSearch({ state: down ? 'down' : 'done', tracks });
      if (down && tries > 1) timer = window.setTimeout(look, AGAIN_MS, tries - 1);
    };
    timer = window.setTimeout(look, PAUSE_MS, TRIES);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [api, draft.step, query, searchable]);

  useEffect(() => {
    if (!reading) return;
    // The guest may write on or choose something else meanwhile. Then this answer comes too late to matter.
    let late = false;
    api.readLink(link).then(
      ({ track, recognised }) => {
        if (late) return;
        setLink(null);
        if (recognised) return setDraft({ step: 'song', track, link });
        setDraft({ step: 'name', title: '', suggested: '', link });
        onTell(t('linkUnread'));
      },
      (error: unknown) => {
        if (late) return;
        setLink(null);
        onFail(error);
      },
    );
    return () => {
      late = true;
    };
  }, [api, reading, link]);

  /** A pasted link is whole, so it is read at once. One typed by hand waits until the guest says it is finished. */
  const write = (value: string) => {
    setPasteHelp(false);
    setText(value);
    setLink(value.length - text.length > TYPED_AT_ONCE && LOOKS_LIKE_LINK.test(value) ? value : null);
  };

  /** Some browsers do not let a page read what was copied, and none do without https. Then the guest pastes it. */
  const askToPaste = () => {
    setPasteHelp(true);
    input.current?.focus();
  };

  const paste = async () => {
    // Straight away, because a phone opens its keyboard only in the same moment as the tap.
    if (!navigator.clipboard?.readText) return askToPaste();
    const copied = await navigator.clipboard.readText().catch(() => null);
    if (!copied) return askToPaste();
    if (LOOKS_LIKE_LINK.test(copied)) return write(copied);
    onTell(t('badLink'));
    input.current?.focus();
  };

  const takeFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > maxUploadMb * 1_000_000) return onTell(t('tooBig', { n: maxUploadMb }));
    const { title, artist } = titleFromFileName(file.name);
    const guess = saysNothing(title) ? '' : [artist, title].filter(Boolean).join(' - ');
    setDraft({ step: 'name', title: guess, suggested: guess, file });
  };

  /** Also the way out of an upload that is taking too long. */
  const startOver = () => {
    stop.current.abort();
    setDraft({ step: 'write' });
    setText('');
    setLink(null);
    setNote('');
  };

  const deliver = (): Promise<AskResult> => {
    const about = { name: name.trim(), note: note.trim(), color };
    if (draft.step === 'song') {
      const { track, link } = draft;
      return api.ask(link || track.source === 'link' ? { link: link ?? track.id, ...about } : { pick: { source: track.source, id: track.id }, ...about });
    }
    if (draft.step !== 'name') return Promise.reject(new Error('nothing to send'));
    const title = draft.title.trim();
    if (draft.file) {
      // Untouched names are left out, so the song's own tags can speak.
      return api.sendFile({ file: draft.file, title: title === draft.suggested ? undefined : title, ...about }, setSending, stop.current.signal);
    }
    return api.ask({ link: draft.link, text: title, ...about });
  };

  const send = async () => {
    const { signal } = (stop.current = new AbortController());
    setSending(draft.step === 'name' && draft.file ? 0 : 1);
    remember('name', name.trim());
    try {
      const result = await deliver();
      setLeaving(true);
      onSent(result);
      setTimeout(() => {
        setLeaving(false);
        setColor(nextColor);
        startOver();
      }, LEAVE_MS);
    } catch (error) {
      if (!signal.aborted) onFail(error);
    } finally {
      setSending(null);
    }
  };

  const writing = draft.step === 'write';
  const typing = writing && query.length > 0;
  const file = draft.step === 'name' ? draft.file : undefined;
  const canSend = draft.step === 'song' || (draft.step === 'name' && (Boolean(draft.title.trim()) || Boolean(draft.file)));
  const busy = sending !== null;

  return (
    <section class={`composer ${typing ? 'typing' : ''} ${leaving ? 'leaving' : ''}`} data-tape={color}>
      <div class="composer-tape">
        <Tape
          color={color}
          spin={busy || reading}
          wind={file && busy ? sending : 0}
          foot={
            writing ? undefined : (
              <div class="from-to">
                <label>
                  <span>{t('yourName')}</span>
                  <input value={name} maxLength={LIMITS.name} autocomplete="nickname" dir={name ? 'auto' : undefined} disabled={busy} onInput={(e) => setName(e.currentTarget.value)} />
                </label>
                <label>
                  <span>{t('dedicate')}</span>
                  <input value={note} maxLength={LIMITS.note} autocomplete="off" dir={note ? 'auto' : undefined} disabled={busy} onInput={(e) => setNote(e.currentTarget.value)} />
                </label>
              </div>
            )
          }
        >
          {writing && (
            <div data-tour="ask">
              <input
                ref={input}
                class="ask"
                type="text"
                inputMode="search"
                enterkeyhint="search"
                autocomplete="off"
                autocorrect="off"
                spellcheck={false}
                dir={text ? 'auto' : undefined}
                aria-label={t('ask')}
                placeholder={t(pasteHelp ? 'pasteHere' : 'ask')}
                value={text}
                maxLength={500}
                onInput={(e) => write(e.currentTarget.value)}
                onBlur={() => setPasteHelp(false)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.currentTarget.blur();
                  if (isLink) setLink(query);
                }}
              />
              <p class="ask-hint" role="status">
                {t(reading ? 'readingLink' : pasteHelp ? 'pasteHow' : 'askHint')}
              </p>
            </div>
          )}
          {draft.step === 'song' && <TapeWords title={draft.track.title} artist={draft.track.artist} />}
          {draft.step === 'name' && (
            <>
              <input
                class="ask"
                type="text"
                dir={draft.title ? 'auto' : undefined}
                aria-label={t('nameIt')}
                placeholder={t('nameIt')}
                maxLength={LIMITS.text}
                disabled={busy}
                value={draft.title}
                onInput={(e) => setDraft({ ...draft, title: e.currentTarget.value })}
              />
              <p class="ask-hint" dir="auto">
                {file ? `${file.name} (${(file.size / 1_000_000).toFixed(1)} MB)` : (draft.link ?? '')}
              </p>
            </>
          )}
        </Tape>
      </div>

      {writing && !typing && (
        <div class="composer-ways">
          <button type="button" class="btn" onClick={paste}>
            <Icon name="link" />
            {t('pasteLink')}
          </button>
          <button type="button" class="btn" data-tour="send-file" onClick={() => filePicker.current?.click()}>
            <Icon name="upload" />
            {t('sendFile')}
          </button>
        </div>
      )}
      <input
        ref={filePicker}
        class="sr"
        type="file"
        tabIndex={-1}
        aria-label={t('sendFile')}
        accept="audio/*,.mp3,.m4a,.aac,.wav,.flac,.aif,.aiff,.ogg,.opus"
        onChange={(e) => {
          takeFile(e.currentTarget.files?.[0]);
          e.currentTarget.value = '';
        }}
      />

      {typing && isLink && !reading && (
        <ul class="results">
          <Choice icon="link" title={t('useLink')} text={query} onPick={() => setLink(query)} />
        </ul>
      )}
      {typing && !isLink && query.length >= 2 && (
        <Results search={search} query={query} t={t} onPick={(track) => setDraft({ step: 'song', track })} onAsTyped={() => setDraft({ step: 'name', title: query.slice(0, LIMITS.text), suggested: '' })} />
      )}

      {!writing && (
        <div class="composer-send">
          {waitText && <p class="hint">{waitText}</p>}
          <button type="button" class="btn btn-main btn-big btn-wide" disabled={!canSend || busy || leaving} onClick={send}>
            {!busy ? t('send') : file ? (sending < 1 ? t('uploading', { n: Math.round(sending * 100) }) : t('checking')) : t('sending')}
          </button>
          <div class="composer-ways">
            <button type="button" class="btn btn-quiet" disabled={busy && !file} onClick={startOver}>
              <Icon name="undo" />
              {t('changeSong')}
            </button>
            <button type="button" class="btn btn-quiet" disabled={busy} onClick={() => setColor(nextColor)}>
              <span class="swatch" data-tape={nextColor(color)} />
              {t('changeColor')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

type ResultsProps = { search: Search; query: string; t: Say; onPick: (track: Track) => void; onAsTyped: () => void };

const Results = ({ search, query, t, onPick, onAsTyped }: ResultsProps) => {
  const { state, tracks } = search;
  const status = state === 'busy' && !tracks.length ? t('searching') : state === 'down' ? t('searchDown') : state === 'done' && !tracks.length ? t('noResults') : '';
  return (
    <div class="results">
      <p class="hint" role="status">
        {status}
      </p>
      <ul aria-label={t('results')} class={state === 'busy' ? 'old' : ''}>
        {tracks.map((track, i) => (
          <li key={`${track.source}${track.id}`}>
            <button type="button" class="result" onClick={() => onPick(track)}>
              <Cover song={{ cover: track.cover, color: i % TAPE_COLORS }} />
              <span class="words">
                <b dir="auto">{track.title}</b>
                <small dir="auto">{track.artist}</small>
              </span>
              <small class="time">{length(track.seconds)}</small>
            </button>
          </li>
        ))}
        <Choice icon="pencil" title={t('asTyped')} text={query} onPick={onAsTyped} />
      </ul>
    </div>
  );
};

/** What to do with the words exactly as they stand in the box. */
const Choice = ({ icon, title, text, onPick }: { icon: IconName; title: string; text: string; onPick: () => void }) => (
  <li>
    <button type="button" class="result as-typed" onClick={onPick}>
      <span class="result-icon">
        <Icon name={icon} />
      </span>
      <span class="words">
        <b>{title}</b>
        <small dir="auto">{text}</small>
      </span>
    </button>
  </li>
);
