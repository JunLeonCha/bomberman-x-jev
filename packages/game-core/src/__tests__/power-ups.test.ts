import { describe, expect, it } from 'vitest';
import { cellCenter, step, type PowerUpKind } from '../index.js';
import { addBomb, arena } from './fixtures.js';

describe('hidden, pending and visible power-ups', () => {
  it('reveals a destroyed crate reward only after its last flame has expired', () => {
    let state = arena();
    state.players.p1!.position = cellCenter({ x: 1, y: 9 });
    state.map.tiles[1]![3] = 'crate';
    state.hiddenPowerUps['3:1'] = 'fire-up';
    addBomb(state, 'test', { x: 1, y: 1 });
    let result = step(state, {});
    state = result.state;
    expect(state.hiddenPowerUps['3:1']).toBeUndefined();
    expect(state.pendingPowerUps['3:1']).toBe('fire-up');
    expect(state.powerUps['3:1']).toBeUndefined();
    expect(result.events.some(event => event.type === 'powerup:revealed')).toBe(false);
    state.tick = 14;
    state = step(state, {}).state;
    expect(state.powerUps['3:1']).toBeUndefined();
    result = step(state, {});
    expect(result.state.tick).toBe(16);
    expect(result.state.pendingPowerUps['3:1']).toBeUndefined();
    expect(result.state.powerUps['3:1']).toEqual({ cell: { x: 3, y: 1 }, kind: 'fire-up' });
    expect(result.events).toContainEqual({ type: 'powerup:revealed', tick: 16, cell: { x: 3, y: 1 }, kind: 'fire-up' });
  });
  it('postpones revelation when a later overlapping explosion extends the flames', () => {
    let state = arena();
    state.players.p1!.position = cellCenter({ x: 1, y: 9 });
    state.map.tiles[1]![3] = 'crate';
    state.hiddenPowerUps['3:1'] = 'bomb-up';
    addBomb(state, 'first', { x: 1, y: 1 });
    addBomb(state, 'later', { x: 5, y: 1 }, 10);
    state = step(state, {}).state;
    state.tick = 9;
    state = step(state, {}).state;
    expect(state.flames['3:1']!.expiresAtTick).toBe(25);
    state.tick = 23;
    state = step(state, {}).state;
    expect(state.pendingPowerUps['3:1']).toBe('bomb-up');
    expect(state.powerUps['3:1']).toBeUndefined();
    expect(step(state, {}).state.powerUps['3:1']!.kind).toBe('bomb-up');
  });
  it.each([
    ['bomb-up', 'bombCapacity', 2, 5], ['fire-up', 'blastRange', 3, 6], ['speed-up', 'speed', 100, 120],
  ] as const)('collects %s by contact and respects its cap', (kind, stat, initialExpected, cap) => {
    let state = arena();
    state.powerUps['1:1'] = { cell: { x: 1, y: 1 }, kind };
    const result = step(state, {});
    state = result.state;
    expect(state.players.p1!.stats[stat]).toBe(initialExpected);
    expect(state.powerUps['1:1']).toBeUndefined();
    expect(result.events).toContainEqual({ type: 'powerup:collected', tick: 1, playerId: 'p1', kind });
    state.players.p1!.stats[stat] = cap;
    state.powerUps['1:1'] = { cell: { x: 1, y: 1 }, kind: kind as PowerUpKind };
    expect(step(state, {}).state.players.p1!.stats[stat]).toBe(cap);
  });
  it('collects by intersecting hitbox even when the center is in the neighboring cell', () => {
    const state = arena();
    state.players.p1!.position = { x: 2681, y: 1500 };
    state.powerUps['3:1'] = { cell: { x: 3, y: 1 }, kind: 'bomb-up' };
    expect(step(state, {}).state.players.p1!.stats.bombCapacity).toBe(2);
  });
  it('destroys an exposed power-up touched by a flame', () => {
    const state = arena();
    state.players.p1!.position = cellCenter({ x: 1, y: 9 });
    state.powerUps['3:1'] = { cell: { x: 3, y: 1 }, kind: 'bomb-up' };
    addBomb(state, 'test', { x: 1, y: 1 });
    const result = step(state, {});
    expect(result.state.powerUps['3:1']).toBeUndefined();
    expect(result.events.some(event => event.type === 'powerup:collected')).toBe(false);
  });
  it('uses a stable ID tie-break when players touch the same bonus', () => {
    const state = arena();
    state.players.p2!.position = { ...state.players.p1!.position };
    state.players = Object.fromEntries(Object.entries(state.players).reverse());
    state.powerUps['1:1'] = { cell: { x: 1, y: 1 }, kind: 'fire-up' };
    const result = step(state, {});
    expect(result.state.players.p1!.stats.blastRange).toBe(3);
    expect(result.state.players.p2!.stats.blastRange).toBe(2);
  });
  it('never lets dead players collect exposed rewards', () => {
    const state = arena();
    state.players.p1!.alive = false;
    state.powerUps['1:1'] = { cell: { x: 1, y: 1 }, kind: 'fire-up' };
    expect(step(state, {}).state.powerUps['1:1']).toBeDefined();
  });
});
