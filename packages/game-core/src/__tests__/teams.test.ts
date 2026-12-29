import { describe, expect, it } from 'vitest';
import { cellCenter, cellKey, createGame, DEFAULT_CONFIG, step, worldToCell, type GameConfig, type GameState } from '../index.js';
import { openGame } from './fixtures.js';

const noFriendlyFire: GameConfig = { ...DEFAULT_CONFIG, teams: { friendlyFire: false, underdogBonus: 1 } };
const IDS = ['a', 'b', 'c', 'd'];

function fight(config: GameConfig = DEFAULT_CONFIG): GameState {
  const state = openGame(IDS, { a: 0, b: 0, c: 1, d: 1 }, config);
  state.players.a!.position = cellCenter({ x: 5, y: 5 });
  state.players.b!.position = cellCenter({ x: 6, y: 5 });
  state.players.c!.position = cellCenter({ x: 5, y: 6 });
  state.players.d!.position = cellCenter({ x: 11, y: 9 });
  return state;
}
const bombOf = (state: GameState, ownerId: string, x: number, y: number): void => {
  state.bombs.x = { id: 'x', ownerId, cell: { x, y }, placedAtTick: state.tick, explodeAtTick: state.tick + 1, blastRange: 2, ownerCanExit: false };
};
const aliveIds = (state: GameState): string[] => Object.values(state.players).filter(player => player.alive).map(player => player.id);

describe('setting up a team match', () => {
  it('needs a valid team for everyone and at least two teams', () => {
    expect(() => createGame(DEFAULT_CONFIG, 1, IDS, 'm', { a: 0, b: 0, c: 0, d: 0 })).toThrow('two teams');
    expect(() => createGame(DEFAULT_CONFIG, 1, IDS, 'm', { a: 0, b: 1, c: 1 })).toThrow('team');
    expect(() => createGame(DEFAULT_CONFIG, 1, IDS, 'm', { a: 0, b: 1, c: 7, d: 1 })).toThrow('team');
    expect(createGame(DEFAULT_CONFIG, 1, IDS, 'm').players.a!.team).toBeNull();
  });

  it('seats teammates side by side: the lowest team on the top corners, the next one below', () => {
    const state = createGame(DEFAULT_CONFIG, 1, IDS, 'm', { a: 1, b: 0, c: 1, d: 0 });
    const cell = (id: string) => cellKey({ x: Math.floor(state.players[id]!.position.x / 1000), y: Math.floor(state.players[id]!.position.y / 1000) });
    expect([cell('b'), cell('d')]).toEqual(['1:1', '11:1']);
    expect([cell('a'), cell('c')]).toEqual(['1:9', '11:9']);
  });

  it('keeps the usual seating when there are no teams', () => {
    const state = createGame(DEFAULT_CONFIG, 1, IDS, 'm');
    expect(state.players.c!.position).toEqual(cellCenter({ x: 1, y: 9 }));
  });

  it('gives a smaller team +1 bomb and +1 range, and nobody in an even match', () => {
    const uneven = createGame(DEFAULT_CONFIG, 1, IDS, 'm', { a: 0, b: 0, c: 0, d: 1 });
    expect(uneven.players.d!.stats).toMatchObject({ bombCapacity: 2, blastRange: 3 });
    expect(uneven.players.a!.stats).toMatchObject({ bombCapacity: 1, blastRange: 2 });
    const even = createGame(DEFAULT_CONFIG, 1, IDS, 'm', { a: 0, b: 0, c: 1, d: 1 });
    expect(Object.values(even.players).every(player => player.stats.bombCapacity === 1 && player.stats.blastRange === 2)).toBe(true);
  });
});

describe('winning as a team', () => {
  it('goes on while both teams have a survivor, even when the others are ships', () => {
    const state = fight();
    state.players.d!.alive = false; // one of team 1 is out, one is left
    state.players.a!.alive = false;
    expect(step(state, {}).state.phase).toBe('playing');
  });

  it('ends as soon as one team is alone, crowning its first survivor by id', () => {
    const state = fight();
    state.players.a!.alive = false;
    state.players.c!.alive = false;
    state.players.d!.alive = false;
    const result = step(state, {}).state;
    expect(result.phase).toBe('finished');
    expect(result.result).toEqual({ winnerId: 'b', reason: 'last-survivor', winnerTeam: 0 });
  });

  it('is a draw when the last survivors of every team fall on the same tick', () => {
    const state = fight();
    for (const id of IDS) {
      const cell = worldToCell(state.players[id]!.position);
      state.flames[cellKey(cell)] = { cell, expiresAtTick: 5 };
    }
    const result = step(state, {}).state;
    expect(aliveIds(result)).toEqual([]);
    expect(result.result).toEqual({ winnerId: null, reason: 'draw' });
  });

  it('is a draw at the deadline when several teams are still alive', () => {
    const state = fight();
    state.tick = state.config.suddenDeath.endTick - 1;
    state.suddenDeath.nextCellIndex = state.suddenDeath.collapsePath.length; // the arena has already closed
    const result = step(state, {}).state;
    expect(result.result).toEqual({ winnerId: null, reason: 'draw' });
  });
});

describe('friendly fire', () => {
  it('kills teammates by default', () => {
    const state = fight();
    bombOf(state, 'a', 5, 5);
    expect(aliveIds(step(state, {}).state)).toEqual(['d']);
  });

  it('spares the lighter\'s teammates when switched off, but still kills the lighter and the enemy', () => {
    const state = fight(noFriendlyFire);
    bombOf(state, 'a', 5, 5);
    expect(aliveIds(step(state, {}).state)).toEqual(['b', 'd']);
  });

  it('spares teammates of a bomb whose owner is already a ship', () => {
    const state = fight(noFriendlyFire);
    state.players.a!.alive = false;
    state.players.c!.position = cellCenter({ x: 7, y: 5 });
    bombOf(state, 'a', 6, 5);
    // b stands on the bomb's own cell and lives, c stands next to it and does not.
    expect(aliveIds(step(state, {}).state)).toEqual(['b', 'd']);
  });

  it('applies the same rule to walking into a flame that is already burning', () => {
    for (const [config, survives] of [[DEFAULT_CONFIG, false], [noFriendlyFire, true]] as const) {
      const state = fight(config);
      state.flames['7:5'] = { cell: { x: 7, y: 5 }, expiresAtTick: 50, ownerIds: ['a'] };
      state.players.b!.position = { x: 6_800, y: 5_500 };
      const after = step(state, { b: { direction: 'right', placeBomb: false } }).state;
      expect(after.players.b!.alive).toBe(survives);
    }
  });

  it('never spares anyone in a match without teams', () => {
    const state = openGame(['a', 'b'], undefined, noFriendlyFire);
    state.players.a!.position = cellCenter({ x: 5, y: 5 });
    state.players.b!.position = cellCenter({ x: 6, y: 5 });
    bombOf(state, 'a', 5, 5);
    expect(aliveIds(step(state, {}).state)).toEqual([]);
  });
});
