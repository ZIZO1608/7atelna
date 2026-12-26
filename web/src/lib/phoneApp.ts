import { useCallback, useEffect, useState } from 'preact/hooks';
import type { GuestApi } from './api.ts';
import type { Lang } from './lang.ts';
import { recall, remember } from './store.ts';

/** Chrome's own way to put the page on the home screen. It is offered once, soon after the page opens. */
type InstallEvent = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> };
let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((tell) => tell());
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  offer = event as InstallEvent;
  changed();
});
window.addEventListener('appinstalled', () => {
  offer = null;
  changed();
});

/** Opened from the icon on the home screen, and not in a browser. */
export const isApp = (): boolean => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** iPads say they are Macs, but no Mac has a touch screen. */
export const isIphone = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isPhone = (): boolean => isIphone() || /Android/.test(navigator.userAgent);
const canPush = (): boolean => window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** `app-first`: an iPhone allows notifications only from the home screen. */
export type PushState = 'none' | 'app-first' | 'off' | 'waiting' | 'on' | 'blocked';

const pushNow = (): PushState => {
  if (!canPush()) return isIphone() && !isApp() && window.isSecureContext ? 'app-first' : 'none';
  if (Notification.permission === 'denied') return 'blocked';
  return 'off';
};

const bytesOf = (key: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0));

const sameBytes = (a: ArrayBuffer | null | undefined, b: Uint8Array): boolean => !!a && a.byteLength === b.length && new Uint8Array(a).every((byte, i) => byte === b[i]);

/** Gets this phone's address from its push service and hands it to the party. */
const signUp = async (api: GuestApi, lang: Lang): Promise<void> => {
  const key = bytesOf((await api.pushKey()).key);
  await navigator.serviceWorker.register('/sw.js');
  const { pushManager } = await navigator.serviceWorker.ready;
  let known = await pushManager.getSubscription();
  // Made for another server, for instance before the data folder was lost. Its messages would never be accepted.
  if (known && !sameBytes(known.options.applicationServerKey, key)) {
    await known.unsubscribe();
    known = null;
  }
  const phone = known ?? (await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  await api.rememberPhone({ ...phone.toJSON(), lang });
};

/** A new browser can take half a minute to get its address, and must not be asked twice at the same time. */
let signingUp: Promise<void> | null = null;
const signUpOnce = (api: GuestApi, lang: Lang): Promise<void> => (signingUp ??= signUp(api, lang).finally(() => (signingUp = null)));

/** The page as an app: whether it can go on the home screen, and whether it may send notifications. */
export const usePhoneApp = (api: GuestApi, lang: Lang, open: boolean) => {
  const [, redraw] = useState(0);
  const [push, setPush] = useState<PushState>(pushNow);
  useEffect(() => {
    const tell = () => redraw((n) => n + 1);
    listeners.add(tell);
    return () => void listeners.delete(tell);
  }, []);

  // Only now, because the party knows by now who this guest is, and the app has to open as the same one.
  useEffect(() => {
    if (document.querySelector('link[rel="manifest"]')) return;
    const link = Object.assign(document.createElement('link'), { rel: 'manifest', href: api.manifest, crossOrigin: 'use-credentials' });
    document.head.append(link);
  }, [api]);

  // Someone who said yes at the last party does not have to say it again at this one.
  useEffect(() => {
    if (!open || !canPush() || Notification.permission !== 'granted' || recall('push') === 'off') return;
    setPush('waiting');
    signUpOnce(api, lang).then(
      () => setPush('on'),
      () => setPush('off'),
    );
  }, [api, lang, open]);

  /** Has to start from a press. Answers with how it went. */
  const turnOn = useCallback(async (): Promise<PushState | 'failed'> => {
    const answer = await Notification.requestPermission();
    if (answer !== 'granted') {
      const state = answer === 'denied' ? 'blocked' : 'off';
      setPush(state);
      return state;
    }
    setPush('waiting');
    try {
      await signUpOnce(api, lang);
    } catch {
      setPush('off');
      return 'failed';
    }
    remember('push', 'on');
    setPush('on');
    return 'on';
  }, [api, lang]);

  const turnOff = useCallback(async () => {
    remember('push', 'off');
    await api.forgetPhone();
    setPush('off');
  }, [api]);

  /** True when the browser asked by itself. Otherwise the guest has to be shown where the button is. */
  const install = useCallback(async (): Promise<boolean> => {
    if (!offer) return false;
    const event = offer;
    offer = null;
    await event.prompt();
    changed();
    return true;
  }, []);

  return { canInstall: !isApp() && (offer !== null || isPhone()), install, push, turnOn, turnOff };
};
