import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, type GameCommand } from '@bomberman/game-core';
import { replayMatch, runBenchmark } from '../index';

describe('headless benchmark and command replay', () => {
  it('rotates every spawn, preserves seed and exactly replays each result', () => {
    const config = structuredClone(DEFAULT_CONFIG);
    config.suddenDeath = { startTick: 5, endTick: 30, warningTicks: 2 };
    const neutral = () => ({ decide: (): GameCommand => ({ direction: null, placeBomb: false }) });
    const report = runBenchmark({ seeds: [19], participants: [{ id: 'first', createPolicy: neutral }, { id: 'second', createPolicy: neutral }], config });
    expect(report.games.map(game => game.spawnOrder)).toEqual([['first', 'second'], ['second', 'first']]);
    for (const game of report.games) {
      expect(game.seed).toBe(19);
      const replayed = replayMatch(game.replay);
      expect(replayed.tick).toBe(game.ticks);
      expect(replayed.result?.winnerId).toBe(game.winnerId);
      expect(replayed.phase).toBe('finished');
    }
    expect(report.policyTiming.externalModelCalls).toBeNull();
    expect(report.policyTiming.modelCosts).toBeNull();
  });

  it('refuses a broken tick stream instead of silently inventing commands', () => {
    expect(() => replayMatch({ engineVersion: '0.1.0', seed: 1, config: structuredClone(DEFAULT_CONFIG), players: ['a', 'b'], matchId: 'bad', frames: [{ tick: 2, commands: {} }] })).toThrow('contiguous');
  });
});
