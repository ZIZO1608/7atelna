import { useEffect, useReducer, useRef } from 'preact/hooks';
import type { Battle, Card, LiveMessage, Me, Party, Saying, Song } from '../../../shared/types.ts';
import type { Connect } from './api.ts';

export type Live<S extends Song> = {
  party: Party | null;
  songs: ReadonlyMap<number, S>;
  /** For the DJ every card, for a guest their own. */
  cards: ReadonlyMap<number, Card>;
  battle: Battle | null;
  me: Me | null;
  up: boolean;
  /** Server clock minus this device's clock. Phones are often minutes off. */
  skew: number;
};

type Change<S extends Song> =
  | { type: 'message'; message: LiveMessage<S> }
  | { type: 'up'; up: boolean }
  | { type: 'me'; edit: (me: Me) => Me }
  | { type: 'song'; song: S }
  /** This phone's own vote in the battle, shown before the server has counted it. */
  | { type: 'side'; side: 0 | 1 | null };

const reduce = <S extends Song>(state: Live<S>, change: Change<S>): Live<S> => {
  switch (change.type) {
    case 'up':
      return state.up === change.up ? state : { ...state, up: change.up };
    case 'me':
      return state.me ? { ...state, me: change.edit(state.me) } : state;
    case 'song':
      return { ...state, songs: new Map(state.songs).set(change.song.id, change.song) };
    case 'side':
      return state.battle ? { ...state, battle: { ...state.battle, mine: change.side } } : state;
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
        battle: message.battle ?? null,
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
    case 'battle': {
      const { battle } = message;
      // The news is the same for everyone. Which side this phone is on, only this phone knows.
      return { ...state, battle: battle && { ...battle, mine: battle.id === state.battle?.id ? state.battle.mine ?? null : null } };
    }
    case 'card':
    case 'say':
    case 'react':
      return state;
  }
};

/** What happens once and is gone, and so is not part of the party's state. */
export type Moments = { react?: (counts: number[]) => void; card?: (card: Card | null) => void; say?: (say: Saying) => void };

/** The party as this page knows it, kept current by the live line. */
export const useLive = <S extends Song>(connect: Connect<S>, moments: Moments = {}) => {
  const [live, change] = useReducer<Live<S>, Change<S>>(reduce, { party: null, songs: new Map(), cards: new Map(), battle: null, me: null, up: true, skew: 0 });
  const on = useRef(moments);
  on.current = moments;

  useEffect(
    () =>
      connect({
        message: (message) => {
          if (message.type === 'react') on.current.react?.(message.counts);
          else if (message.type === 'card') on.current.card?.(message.card);
          else if (message.type === 'say') on.current.say?.(message.say);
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
