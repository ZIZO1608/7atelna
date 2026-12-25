import { useEffect, useReducer, useRef } from 'preact/hooks';
import type { Card, LiveMessage, Me, Party, Song } from '../../../shared/types.ts';
import type { Connect } from './api.ts';

export type Live<S extends Song> = {
  party: Party | null;
  songs: ReadonlyMap<number, S>;
  /** For the DJ every card, for a guest their own. */
  cards: ReadonlyMap<number, Card>;
  me: Me | null;
  up: boolean;
  /** Server clock minus this device's clock. Phones are often minutes off. */
  skew: number;
};

type Change<S extends Song> =
  | { type: 'message'; message: LiveMessage<S> }
  | { type: 'up'; up: boolean }
  | { type: 'me'; edit: (me: Me) => Me }
  | { type: 'song'; song: S };

const reduce = <S extends Song>(state: Live<S>, change: Change<S>): Live<S> => {
  switch (change.type) {
    case 'up':
      return state.up === change.up ? state : { ...state, up: change.up };
    case 'me':
      return state.me ? { ...state, me: change.edit(state.me) } : state;
    case 'song':
      return { ...state, songs: new Map(state.songs).set(change.song.id, change.song) };
    case 'message':
      return receive(state, change.message);
  }
};

const receive = <S extends Song>(state: Live<S>, message: LiveMessage<S>): Live<S> => {
  switch (message.type) {
    case 'hello':
      return {
        party: message.party,
        songs: new Map(message.songs.map((song) => [song.id, song])),
        // A server from before cards does not send any.
        cards: new Map((message.cards ?? []).map((card) => [card.id, card])),
        me: message.me,
        up: true,
        skew: message.now - Date.now(),
      };
    case 'party': {
      // The DJ can make the wait longer or shorter while a guest is in the middle of one.
      const longer = message.party.cooldownMin - (state.party ?? message.party).cooldownMin;
      const me = state.me?.nextAskAt ? { ...state.me, nextAskAt: state.me.nextAskAt + longer * 60_000 } : state.me;
      return { ...state, party: message.party, me };
    }
    case 'songs': {
      const songs = new Map(state.songs);
      for (const song of message.up) songs.set(song.id, song);
      for (const id of message.gone) songs.delete(id);
      return { ...state, songs };
    }
    case 'cards': {
      const cards = new Map(state.cards);
      for (const card of message.up) cards.set(card.id, card);
      for (const id of message.gone) cards.delete(id);
      return { ...state, cards };
    }
    case 'card':
    case 'react':
      return state;
  }
};

/** The party as this page knows it, kept current by the live line. */
export const useLive = <S extends Song>(connect: Connect<S>, onReact?: (counts: number[]) => void, onCard?: (card: Card | null) => void) => {
  const [live, change] = useReducer<Live<S>, Change<S>>(reduce, { party: null, songs: new Map(), cards: new Map(), me: null, up: true, skew: 0 });
  const react = useRef(onReact);
  react.current = onReact;
  const open = useRef(onCard);
  open.current = onCard;

  useEffect(
    () =>
      connect({
        message: (message) => {
          if (message.type === 'react') react.current?.(message.counts);
          else if (message.type === 'card') open.current?.(message.card);
          else change({ type: 'message', message });
        },
        up: (up) => change({ type: 'up', up }),
      }),
    [connect],
  );
  return { live, change };
};

/** Waiting songs, most wanted first. The older request wins a tie. */
export const byVotes = (a: Song, b: Song): number => b.votes - a.votes || a.askedAt - b.askedAt;
export const byNewest = (a: Song, b: Song): number => b.askedAt - a.askedAt;
export const byLine = (a: Song, b: Song): number => a.order - b.order;
export const byLastChange = (a: Song, b: Song): number => b.changedAt - a.changedAt;

export const pick = <S extends Song>(songs: ReadonlyMap<number, S>, status: S['status'], order: (a: S, b: S) => number): S[] =>
  [...songs.values()].filter((song) => song.status === status).sort(order);
