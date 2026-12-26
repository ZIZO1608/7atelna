import type { Lang } from './lang.ts';

/** A day on the calendar as 2026-12-31. Written like this, the later day is also the later word. */
export type Day = string;

const two = (n: number): string => String(n).padStart(2, '0');
const write = (date: Date): Day => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
/** Noon, because clocks change at night. */
const read = (day: Day): Date => new Date(`${day}T12:00`);

export const today = (): Day => write(new Date());

export const daysLater = (day: Day, days: number): Day => {
  const date = read(day);
  date.setDate(date.getDate() + days);
  return write(date);
};

/** The same day of another month, or its last one when it is shorter. */
export const monthsLater = (day: Day, months: number): Day => {
  const from = read(day);
  const last = new Date(from.getFullYear(), from.getMonth() + months + 1, 0, 12);
  last.setDate(Math.min(from.getDate(), last.getDate()));
  return write(last);
};

/** Every day of the month this one is in. */
export const monthOf = (day: Day): Day[] => {
  const from = read(day);
  const count = new Date(from.getFullYear(), from.getMonth() + 1, 0).getDate();
  return Array.from({ length: count }, (_, i) => `${day.slice(0, 8)}${two(i + 1)}`);
};

const locale = (lang: Lang): string => (lang === 'ar' ? 'ar-SY-u-nu-latn' : 'en-GB');
export const sameLang = (): Lang => (document.documentElement.lang === 'en' ? 'en' : 'ar');

export const monthText = (day: Day, lang: Lang): string => `${read(day).toLocaleDateString(locale(lang), { month: 'long' })} ${day.slice(0, 4)}`;

/** The weekday helps with a day that is near, the year with one that is not. */
export const dayText = (day: Day, lang: Lang): string =>
  read(day).toLocaleDateString(locale(lang), { day: 'numeric', month: 'long', ...(day.slice(0, 4) === today().slice(0, 4) ? { weekday: 'long' } : { year: 'numeric' }) });

/** The week begins on Saturday in Arabic, and on Sunday in English. */
export const weekdays = (lang: Lang): { weekday: number; short: string; long: string }[] =>
  Array.from({ length: 7 }, (_, i) => {
    const weekday = (i + (lang === 'ar' ? 6 : 0)) % 7;
    // The first of November 2026 is a Sunday.
    const date = new Date(2026, 10, 1 + weekday, 12);
    return { weekday, short: date.toLocaleDateString(locale(lang), { weekday: lang === 'ar' ? 'narrow' : 'short' }), long: date.toLocaleDateString(locale(lang), { weekday: 'long' }) };
  });
