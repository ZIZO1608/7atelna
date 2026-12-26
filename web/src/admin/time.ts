import { LIMITS } from '../../../shared/types.ts';

/** Epoch to what a datetime-local field wants, in this computer's own time zone. */
export const toLocalInput = (at: number): string => {
  const date = new Date(at);
  return new Date(at - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export const fromLocalInput = (value: string): number | null => {
  const at = new Date(value).getTime();
  return Number.isNaN(at) ? null : at;
};

/** The day this many days from now, as a date field wants it. */
export const dayFromNow = (days: number): string => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toLocalInput(date.getTime()).slice(0, 10);
};

/** 8 in the morning after that night: late enough for any party. */
export const morningAfter = (night: string): number | null => {
  const date = new Date(`${night}T08:00`);
  date.setDate(date.getDate() + 1);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
};

/** The end of that day. */
export const midnightAfter = (night: string): number => {
  const date = new Date(`${night}T00:00`);
  date.setDate(date.getDate() + 1);
  return date.getTime();
};

/** What is wrong with this end time, if anything. */
export const badEnd = (at: number): 'endsPast' | 'endsFar' | null => {
  const left = at - Date.now();
  return left <= 0 ? 'endsPast' : left > LIMITS.partyDays * 24 * 3_600_000 ? 'endsFar' : null;
};
