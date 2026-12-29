import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, collapseTick, step, warnedCells } from '../index.js';
import { addBomb, arena } from './fixtures.js';

function collapseArena() {
  const state = arena();
  state.suddenDeath.collapsePath = [{ x: 3, y: 3 }, { x: 5, y: 3 }, { x: 7, y: 3 }];
  return state;
}

describe('spiral sudden death and match deadlines', () => {
  it('uses exact 120/180-second boundaries and a public deterministic schedule', () => {
    expect(DEFAULT_CONFIG.suddenDeath.startTick).toBe(120 * DEFAULT_CONFIG.tickRate);
    expect(DEFAULT_CONFIG.suddenDeath.endTick).toBe(180 * DEFAULT_CONFIG.tickRate);
    expect(collapseTick(DEFAULT_CONFIG, 0, 3)).toBe(3600);
    expect(collapseTick(DEFAULT_CONFIG, 1, 3)).toBe(4500);
    expect(collapseTick(DEFAULT_CONFIG, 2, 3)).toBe(5400);
  });
  it('warns 15 ticks before the first fall, keeps that cell public, then closes it at tick 3600', () => {
    let state = collapseArena();
    state.tick = 3583;
    let result = step(state, {});
    expect(result.events.some(event => event.type === 'sudden-death:warning')).toBe(false);
    expect(warnedCells(result.state)).toEqual([]);
    result = step(result.state, {});
    state = result.state;
    expect(result.events).toContainEqual({ type: 'sudden-death:warning', tick: 3585, cell: { x: 3, y: 3 } });
    expect(warnedCells(state)).toEqual([{ x: 3, y: 3 }]);
    expect(state.map.tiles[3]![3]).toBe('floor');
    state.tick = 3598;
    state = step(state, {}).state;
    expect(state.map.tiles[3]![3]).toBe('floor');
    result = step(state, {});
    expect(result.state.map.tiles[3]![3]).toBe('wall');
    expect(result.state.suddenDeath.nextCellIndex).toBe(1);
    expect(warnedCells(result.state)).toEqual([]);
    expect(result.events).toContainEqual({ type: 'sudden-death:crushed', tick: 3600, cell: { x: 3, y: 3 } });
  });
  it('crushes a bomb and all bonus stages without triggering an explosion', () => {
    const state = collapseArena();
    state.tick = 3599;
    addBomb(state, 'crushed', { x: 3, y: 3 }, 5000);
    state.hiddenPowerUps['3:3'] = 'bomb-up';
    state.pendingPowerUps['3:3'] = 'fire-up';
    state.powerUps['3:3'] = { cell: { x: 3, y: 3 }, kind: 'speed-up' };
    const result = step(state, {});
    expect(result.state.bombs.crushed).toBeUndefined();
    expect(result.state.hiddenPowerUps['3:3']).toBeUndefined();
    expect(result.state.pendingPowerUps['3:3']).toBeUndefined();
    expect(result.state.powerUps['3:3']).toBeUndefined();
    expect(result.events.some(event => event.type === 'bomb:exploded')).toBe(false);
    expect(Object.keys(result.state.flames)).toHaveLength(0);
  });
  it('removes lingering flames when their cell turns into a wall', () => {
    const state = collapseArena();
    state.tick = 3599;
    state.flames['3:3'] = { cell: { x: 3, y: 3 }, expiresAtTick: 3610 };
    expect(step(state, {}).state.flames['3:3']).toBeUndefined();
  });
  it('eliminates every player whose hitbox intersects the falling block simultaneously', () => {
    const state = collapseArena();
    state.tick = 3599;
    state.players.p1!.position = { x: 2681, y: 3500 };
    state.players.p2!.position = { x: 4319, y: 3500 };
    const result = step(state, {});
    expect(result.state.players.p1!.alive).toBe(false);
    expect(result.state.players.p2!.alive).toBe(false);
    expect(result.state.result).toEqual({ winnerId: null, reason: 'draw' });
  });
  it('does not advance simulation beyond the deadline', () => {
    const state = collapseArena();
    state.tick = 5399;
    const result = step(state, {});
    expect(result.state.tick).toBe(5400);
    expect(result.state.phase).toBe('finished');
    expect(result.state.result).toEqual({ winnerId: null, reason: 'draw' });
    expect(step(result.state, {}).state.tick).toBe(5400);
  });
  it('makes fallen walls block later movement and flame propagation', () => {
    let state = collapseArena();
    state.tick = 3599;
    state = step(state, {}).state;
    state.players.p1!.position = { x: 2500, y: 3500 };
    state.players.p1!.stats.speed = 5000;
    state = step(state, { p1: { direction: 'right', placeBomb: false } }).state;
    expect(state.players.p1!.position.x).toBe(2680);
    state.players.p1!.position = { x: 1500, y: 9500 };
    addBomb(state, 'test', { x: 1, y: 3 }, state.tick + 1, 5);
    const result = step(state, {});
    expect(result.state.flames['3:3']).toBeUndefined();
    expect(result.state.flames['4:3']).toBeUndefined();
  });
});
