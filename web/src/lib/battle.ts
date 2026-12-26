import type { Battle } from '../../../shared/types.ts';
import { BATTLE_SECONDS } from '../../../shared/types.ts';
import { useSecondsLeft } from './countdown.ts';

export type BattleNow = {
  battle: Battle;
  left: number;
  /** Voting, then a breath in which the last votes arrive, then the winner. */
  phase: 'voting' | 'counting' | 'over';
  /** Null while it is open, and when nobody won. */
  winner: 0 | 1 | null;
};

/** How long the counting takes, in seconds. The server hands on the last vote well within it. */
const COUNTING = 2;

/** The battle as it stands, until `keep` seconds after its end. */
export const useBattle = (battle: Battle | null, skew: number, keep: number): BattleNow | null => {
  const left = useSecondsLeft(battle?.endsAt ?? null, skew, BATTLE_SECONDS + 5, -keep);
  if (!battle || left === null) return null;
  const phase = left > 0 ? 'voting' : left > -COUNTING ? 'counting' : 'over';
  const [a, b] = battle.sides;
  const winner = phase !== 'over' || a.votes === b.votes ? null : a.votes > b.votes ? 0 : 1;
  return { battle, left: Math.min(BATTLE_SECONDS, Math.max(0, left)), phase, winner };
};
