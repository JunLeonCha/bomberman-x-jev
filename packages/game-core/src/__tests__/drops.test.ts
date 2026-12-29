import { describe, expect, it } from 'vitest';
import { cellCenter, cellKey, DEFAULT_CONFIG, step, type GameState, type PowerUpKind } from '../index.js';
import { eliminate, openGame } from './fixtures.js';

function give(state: GameState, id: string, kind: PowerUpKind): GameState {
  const position = state.players[id]!.position;
  const cell = { x: Math.floor(position.x / 1000), y: Math.floor(position.y / 1000) };
  state.powerUps[cellKey(cell)] = { cell, kind };
  return step(state, {}).state;
}

function duel(): GameState {
  const state = openGame(['p1', 'p2', 'p3']); // the third player keeps the match going when p1 falls
  state.players.p3!.position = cellCenter({ x: 11, y: 1 });
  state.players.p2!.position = cellCenter({ x: 11, y: 9 });
  state.players.p1!.position = cellCenter({ x: 5, y: 5 });
  return state;
}

describe('bonuses are kept track of as they are won', () => {
  it('counts each pickup that changed a stat', () => {
    let state = duel();
    state = give(state, 'p1', 'bomb-up');
    state = give(state, 'p1', 'bomb-up');
    state = give(state, 'p1', 'fire-up');
    state = give(state, 'p1', 'speed-up');
    expect(state.players.p1!.bonuses).toEqual({ bombUp: 2, fireUp: 1, speedUp: 1 });
    expect(state.players.p1!.stats).toMatchObject({ bombCapacity: 3, blastRange: 3, speed: 100 });
  });

  it('does not count a pickup that was wasted on a full stat', () => {
    let state = duel();
    state.players.p1!.stats = { speed: DEFAULT_CONFIG.player.maxSpeed, bombCapacity: DEFAULT_CONFIG.bomb.maxCapacity, blastRange: DEFAULT_CONFIG.bomb.maxRange };
    state = give(state, 'p1', 'bomb-up');
    state = give(state, 'p1', 'fire-up');
    state = give(state, 'p1', 'speed-up');
    expect(state.players.p1!.bonuses).toEqual({ bombUp: 0, fireUp: 0, speedUp: 0 });
  });
});

describe('bonuses come back when their owner is eliminated', () => {
  function rich(): GameState {
    let state = duel();
    for (const kind of ['bomb-up', 'bomb-up', 'fire-up', 'speed-up'] as const) state = give(state, 'p1', kind);
    return state;
  }

  it('scatters exactly what was won, on distinct free floor cells, visible to everyone', () => {
    const state = rich();
    state.bombs.b = { id: 'b', ownerId: 'p2', cell: { x: 4, y: 4 }, placedAtTick: 0, explodeAtTick: 999, blastRange: 1, ownerCanExit: false };
    const { state: after, events } = eliminate(state, 'p1');
    const dropped = events.filter(event => event.type === 'powerup:dropped');
    expect(dropped.map(event => event.kind).sort()).toEqual(['bomb-up', 'bomb-up', 'fire-up', 'speed-up']);
    expect(Object.values(after.powerUps)).toHaveLength(4);
    const cells = Object.values(after.powerUps).map(item => cellKey(item.cell));
    expect(new Set(cells).size).toBe(4);
    for (const item of Object.values(after.powerUps)) {
      expect(after.map.tiles[item.cell.y]![item.cell.x]).toBe('floor');
      expect(cellKey(item.cell)).not.toBe('4:4');
      expect(cellKey(item.cell)).not.toBe('5:5'); // the flame that killed p1
      expect(cellKey(item.cell)).not.toBe('11:9'); // where p2 stands
    }
    expect(after.players.p1!.bonuses).toEqual({ bombUp: 0, fireUp: 0, speedUp: 0 });
  });

  it('is deterministic for a given seed and different for another one', () => {
    const where = (seed: number): string[] => {
      const state = rich();
      state.seed = seed;
      return Object.keys(eliminate(state, 'p1').state.powerUps).sort();
    };
    expect(where(42)).toEqual(where(42));
    expect(where(42)).not.toEqual(where(43));
  });

  it('never drops on walls, crates, fire, bombs or a standing player, and loses what does not fit', () => {
    const state = rich();
    for (let y = 1; y < state.map.height - 1; y++) for (let x = 1; x < state.map.width - 1; x++) state.map.tiles[y]![x] = 'wall';
    for (const [x, y] of [[5, 5], [3, 1], [5, 1], [7, 1], [9, 1], [11, 9]] as const) state.map.tiles[y]![x] = 'floor';
    state.bombs.b = { id: 'b', ownerId: 'p2', cell: { x: 3, y: 1 }, placedAtTick: 0, explodeAtTick: 999, blastRange: 1, ownerCanExit: false };
    const { state: after, events } = eliminate(state, 'p1');
    expect(Object.keys(after.powerUps).sort()).toEqual(['5:1', '7:1', '9:1']);
    expect(events.filter(event => event.type === 'powerup:dropped')).toHaveLength(3);
  });

  it('gives back nothing for a stat that was only a head start, nor for a player who won nothing', () => {
    const poor = duel();
    expect(eliminate(poor, 'p1').events.filter(event => event.type === 'powerup:dropped')).toEqual([]);
    const underdog = openGame(['a', 'b', 'c', 'd'], { a: 0, b: 0, c: 0, d: 1 });
    const solo = eliminate(underdog, 'd');
    expect(underdog.players.d!.stats).toMatchObject({ bombCapacity: 2, blastRange: 3 });
    expect(solo.events.filter(event => event.type === 'powerup:dropped')).toEqual([]);
  });

  it('keeps dropped items collectable by the survivors', () => {
    let state = rich();
    state = eliminate(state, 'p1').state;
    const [item] = Object.values(state.powerUps);
    state.players.p2!.position = cellCenter(item!.cell);
    const after = step(state, {});
    expect(after.events).toContainEqual({ type: 'powerup:collected', tick: after.state.tick, playerId: 'p2', kind: item!.kind });
  });
});
