import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '@bomberman/game-core';
import { formatClock, fuseProgress, loadout, secondsLeft } from './hud';

const { startTick, endTick } = DEFAULT_CONFIG.suddenDeath;

describe('Match HUD', () => {
  it('marks the closing of the arena two thirds of the way along the fuse', () => {
    expect(fuseProgress(0, { startTick, endTick }).closing).toBeCloseTo(2 / 3);
  });

  it('burns the fuse from start to end and never past it', () => {
    expect(fuseProgress(0, { startTick, endTick }).burnt).toBe(0);
    expect(fuseProgress(endTick, { startTick, endTick }).burnt).toBe(1);
    expect(fuseProgress(endTick + 90, { startTick, endTick }).burnt).toBe(1);
  });

  it('announces the closing exactly at its first tick', () => {
    expect(fuseProgress(startTick - 1, { startTick, endTick }).closed).toBe(false);
    expect(fuseProgress(startTick, { startTick, endTick }).closed).toBe(true);
  });

  it('counts whole seconds down to zero, three minutes at the start', () => {
    expect(formatClock(secondsLeft(0, endTick))).toBe('03:00');
    expect(secondsLeft(endTick - 1, endTick)).toBe(1);
    expect(secondsLeft(endTick, endTick)).toBe(0);
    expect(secondsLeft(endTick + 30, endTick)).toBe(0);
  });

  it('reads speed as a number of bonuses, and a virus slowdown as none rather than a negative count', () => {
    const { initialSpeed, speedBonus } = DEFAULT_CONFIG.player;
    expect(loadout({ speed: initialSpeed, bombCapacity: 1, blastRange: 2 })).toEqual({ bombs: 1, range: 2, speed: 0 });
    expect(loadout({ speed: initialSpeed + 2 * speedBonus, bombCapacity: 3, blastRange: 4 }).speed).toBe(2);
    expect(loadout({ speed: DEFAULT_CONFIG.virus.speed, bombCapacity: 1, blastRange: 2 }).speed).toBe(0);
  });
});
