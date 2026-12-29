import { DEFAULT_CONFIG, type PublicPlayerState } from '@bomberman/game-core';

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/** The match clock drawn as a burning fuse: how much has burnt, and where the arena starts closing. */
export function fuseProgress(tick: number, suddenDeath: { startTick: number; endTick: number }): { burnt: number; closing: number; closed: boolean } {
  const end = Math.max(1, suddenDeath.endTick);
  return { burnt: clamp(tick / end), closing: clamp(suddenDeath.startTick / end), closed: tick >= suddenDeath.startTick };
}

export function secondsLeft(tick: number, endTick: number, tickRate = DEFAULT_CONFIG.tickRate): number {
  return Math.ceil(Math.max(0, endTick - tick) / tickRate);
}

export const formatClock = (seconds: number): string => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

/** What the side panels show for a player. Speed reads as a number of bonuses, since raw units mean nothing to a player. */
export function loadout(stats: PublicPlayerState['stats']): { bombs: number; range: number; speed: number } {
  const { initialSpeed, speedBonus } = DEFAULT_CONFIG.player;
  return { bombs: stats.bombCapacity, range: stats.blastRange, speed: Math.max(0, Math.round((stats.speed - initialSpeed) / speedBonus)) };
}
