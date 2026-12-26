import type { Push } from '../../shared/types.ts';
import { say } from './lib/lang.ts';

/** Runs while the page is closed: shows what the party sends to this phone, and opens the party when it is pressed. */

// TypeScript knows either pages or workers. This is the little of the second that is used here.
type Later = Event & { waitUntil: (work: Promise<unknown>) => void };
type PushEvent = Later & { data: { json: () => Push } | null };
type PressEvent = Later & { notification: Notification };
type Tab = { url: string; focus: () => Promise<unknown> };
type Worker = {
  addEventListener: ((type: 'push', run: (event: PushEvent) => void) => void) & ((type: 'notificationclick', run: (event: PressEvent) => void) => void) & ((type: 'install' | 'activate', run: (event: Later) => void) => void);
  registration: { showNotification: (title: string, options: object) => Promise<void> };
  clients: { matchAll: (which: object) => Promise<Tab[]>; openWindow: (url: string) => Promise<unknown>; claim: () => Promise<void> };
  skipWaiting: () => Promise<void>;
};
const worker = self as unknown as Worker;

const wordsOf = ({ kind, song, party, lang }: Push): [title: string, body: string] => {
  switch (kind) {
    case 'next':
      return [say(lang, 'pushNext'), say(lang, 'pushNextText', { song })];
    case 'playing':
      return [say(lang, 'pushPlaying'), song];
    case 'needs-file':
      return [say(lang, 'pushFile'), say(lang, 'pushFileText', { song })];
    case 'card':
      return [say(lang, 'pushCard'), say(lang, 'pushCardText')];
    case 'recap':
      return [say(lang, 'pushRecap'), say(lang, 'pushRecapText', { party })];
  }
};

worker.addEventListener('install', (event) => event.waitUntil(worker.skipWaiting()));
worker.addEventListener('activate', (event) => event.waitUntil(worker.clients.claim()));

worker.addEventListener('push', (event) => {
  const push = event.data?.json();
  if (!push) return;
  const [title, body] = wordsOf(push);
  event.waitUntil(
    worker.registration.showNotification(title, {
      body,
      lang: push.lang,
      dir: push.lang === 'ar' ? 'rtl' : 'ltr',
      icon: '/icon-192.png',
      tag: push.tag,
      renotify: true,
      vibrate: [120, 70, 260],
      data: { path: `/${push.code}` },
    }),
  );
});

worker.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { path } = event.notification.data as { path: string };
  const open = async () => {
    const tabs = await worker.clients.matchAll({ type: 'window' });
    const tab = tabs.find(({ url }) => new URL(url).pathname.toLowerCase() === path.toLowerCase());
    return tab ? tab.focus() : worker.clients.openWindow(path);
  };
  event.waitUntil(open());
});
