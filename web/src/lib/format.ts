/** 271 → "4:31" */
export const length = (seconds: number | null): string =>
  seconds ? `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}` : '';

/** 754 → "12:34", for a clock that runs down. */
export const runDown = (seconds: number): string => `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`;

/** The hour as the phone's owner writes it, in Western digits. */
export const clock = (at: number): string =>
  new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** "Thursday 31 December", with the month names people here use. */
export const day = (at: number, lang: 'ar' | 'en'): string =>
  new Date(at).toLocaleDateString(lang === 'ar' ? 'ar-SY-u-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

export const minutesUntil = (at: number, now: number): number => Math.max(1, Math.ceil((at - now) / 60_000));

/** The same cover in a size that suits a small picture on weak internet. */
export const smallCover = (cover: string): string =>
  cover
    .replace(/\/\d+x\d+-(\d+-\d+-\d+-\d+\.jpg)$/, '/250x250-$1')
    .replace(/\/500x500bb\./, '/200x200bb.')
    .replace(/\/hqdefault\.jpg$/, '/mqdefault.jpg');
