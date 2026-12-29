import { describe, expect, it } from 'vitest';
import { cellCenter, step } from '../index.js';
import { addBomb, arena } from './fixtures.js';

describe('bomb placement and authoritative explosions', () => {
  it('places after movement, centered on the containing cell, with a 60-tick fuse', () => {
    const state = arena();
    state.players.p1!.position.x = 1950;
    const result = step(state, { p1: { direction: 'right', placeBomb: true } });
    const bomb = Object.values(result.state.bombs)[0]!;
    expect(bomb.cell).toEqual({ x: 2, y: 1 });
    expect(bomb.placedAtTick).toBe(1);
    expect(bomb.explodeAtTick).toBe(61);
    expect(result.events).toContainEqual({ type: 'bomb:placed', tick: 1, bombId: bomb.id, playerId: 'p1' });
  });
  it('respects fuse and flame boundaries exactly', () => {
    let state = step(arena(), { p1: { direction: null, placeBomb: true } }).state;
    state.players.p1!.position = cellCenter({ x: 7, y: 7 });
    state.tick = 59;
    state = step(state, {}).state;
    expect(Object.values(state.bombs)).toHaveLength(1);
    state = step(state, {}).state;
    expect(state.tick).toBe(61);
    expect(Object.values(state.bombs)).toHaveLength(0);
    expect(state.flames['1:1']!.expiresAtTick).toBe(76);
    state.tick = 74;
    state = step(state, {}).state;
    expect(state.flames['1:1']).toBeDefined();
    state = step(state, {}).state;
    expect(state.flames['1:1']).toBeUndefined();
  });
  it('rejects poses by dead players or above capacity', () => {
    let state = step(arena(), { p1: { direction: null, placeBomb: true } }).state;
    state.players.p1!.position = cellCenter({ x: 3, y: 1 });
    expect(Object.keys(step(state, { p1: { direction: null, placeBomb: true } }).state.bombs)).toHaveLength(1);
    state = arena();
    state.players.p1!.alive = false;
    expect(Object.keys(step(state, { p1: { direction: null, placeBomb: true } }).state.bombs)).toHaveLength(0);
  });
  it('refuses a second bomb on an occupied cell even if capacity is available', () => {
    let state = arena();
    state.players.p1!.stats.bombCapacity = 5;
    state = step(state, { p1: { direction: null, placeBomb: true } }).state;
    expect(Object.keys(step(state, { p1: { direction: null, placeBomb: true } }).state.bombs)).toHaveLength(1);
  });
  it('uses player ID as a stable tie-break for simultaneous placement on the same cell', () => {
    const state = arena();
    state.players.p2!.position = { ...state.players.p1!.position };
    const result = step(state, { p2: { direction: null, placeBomb: true }, p1: { direction: null, placeBomb: true } });
    expect(Object.values(result.state.bombs)).toHaveLength(1);
    expect(Object.values(result.state.bombs)[0]!.ownerId).toBe('p1');
  });
  it('captures blast range on placement rather than reading future player stats', () => {
    let state = step(arena(), { p1: { direction: null, placeBomb: true } }).state;
    state.players.p1!.stats.blastRange = 6;
    state.players.p1!.position = cellCenter({ x: 7, y: 7 });
    state.tick = 60;
    state = step(state, {}).state;
    expect(state.flames['3:1']).toBeDefined();
    expect(state.flames['4:1']).toBeUndefined();
  });
  it('propagates in a cross, stops before walls and on the first crate', () => {
    const state = arena();
    state.players.p1!.position = cellCenter({ x: 1, y: 9 });
    state.map.tiles[5]![4] = 'wall';
    state.map.tiles[5]![6] = 'crate';
    addBomb(state, 'test', { x: 5, y: 5 }, 1, 3);
    const result = step(state, {});
    expect(result.state.flames['5:5']).toBeDefined();
    expect(result.state.flames['5:2']).toBeDefined();
    expect(result.state.flames['4:5']).toBeUndefined();
    expect(result.state.flames['3:5']).toBeUndefined();
    expect(result.state.flames['6:5']).toBeDefined();
    expect(result.state.flames['7:5']).toBeUndefined();
    expect(result.state.flames['6:6']).toBeUndefined();
    expect(result.state.map.tiles[5]![6]).toBe('floor');
    expect(result.events).toContainEqual({ type: 'crate:destroyed', tick: 1, cell: { x: 6, y: 5 } });
  });
  it('resolves the complete chain in the same tick regardless of insertion order', () => {
    const original = arena();
    original.players.p1!.position = cellCenter({ x: 1, y: 9 });
    addBomb(original, 'c', { x: 7, y: 3 }, 999);
    addBomb(original, 'b', { x: 5, y: 3 }, 999);
    addBomb(original, 'a', { x: 3, y: 3 }, 1);
    const reversed = structuredClone(original);
    reversed.bombs = Object.fromEntries(Object.entries(reversed.bombs).reverse());
    const result = step(original, {});
    expect(result).toEqual(step(reversed, {}));
    expect(result.events.filter(event => event.type === 'bomb:exploded')).toHaveLength(3);
    expect(Object.keys(result.state.bombs)).toHaveLength(0);
  });
  it('uses a shared obstacle photograph for all simultaneous explosions', () => {
    const state = arena();
    state.players.p1!.position = cellCenter({ x: 1, y: 9 });
    state.map.tiles[3]![5] = 'crate';
    addBomb(state, 'first', { x: 3, y: 3 }, 1, 4);
    addBomb(state, 'second', { x: 5, y: 5 }, 1, 4);
    const reversed = structuredClone(state);
    reversed.bombs = Object.fromEntries(Object.entries(reversed.bombs).reverse());
    const result = step(state, {});
    expect(result).toEqual(step(reversed, {}));
    expect(result.state.flames['5:3']).toBeDefined();
    expect(result.state.flames['6:3']).toBeUndefined();
    expect(result.state.flames['5:2']).toBeUndefined();
    expect(result.events.filter(event => event.type === 'crate:destroyed')).toHaveLength(1);
  });
  it('immediately detonates a newly placed bomb on an existing flame', () => {
    const state = arena();
    state.flames['1:1'] = { cell: { x: 1, y: 1 }, expiresAtTick: 5 };
    const result = step(state, { p1: { direction: null, placeBomb: true } });
    expect(result.events.some(event => event.type === 'bomb:placed')).toBe(true);
    expect(result.events.some(event => event.type === 'bomb:exploded')).toBe(true);
    expect(Object.keys(result.state.bombs)).toHaveLength(0);
  });
  it('keeps overlapping flames until their latest expiry', () => {
    const state = arena();
    state.players.p1!.position = cellCenter({ x: 1, y: 9 });
    state.flames['5:3'] = { cell: { x: 5, y: 3 }, expiresAtTick: 100 };
    addBomb(state, 'test', { x: 3, y: 3 });
    expect(step(state, {}).state.flames['5:3']!.expiresAtTick).toBe(100);
    state.flames['5:3']!.expiresAtTick = 4;
    expect(step(state, {}).state.flames['5:3']!.expiresAtTick).toBe(16);
  });
  it('uses hitbox contact for lethal flames and allows exact edge tangency', () => {
    const state = arena();
    state.flames['3:1'] = { cell: { x: 3, y: 1 }, expiresAtTick: 10 };
    state.players.p1!.position = { x: 2681, y: 1500 };
    expect(step(state, {}).state.players.p1!.alive).toBe(false);
    state.players.p1!.position.x = 2680;
    expect(step(state, {}).state.players.p1!.alive).toBe(true);
  });
  it('does not kill a player on the exact tick a flame expires', () => {
    const state = arena();
    state.flames['1:1'] = { cell: { x: 1, y: 1 }, expiresAtTick: 1 };
    expect(step(state, {}).state.players.p1!.alive).toBe(true);
  });
  it('kills while crossing an existing flame even if a fast move ends outside it', () => {
    const state = arena();
    state.players.p1!.stats.speed = 5000;
    state.flames['3:1'] = { cell: { x: 3, y: 1 }, expiresAtTick: 10 };
    const result = step(state, { p1: { direction: 'right', placeBomb: false } });
    expect(result.state.players.p1!.position.x).toBe(6500);
    expect(result.state.players.p1!.alive).toBe(false);
  });
  it('does not let a player escape a flame already touching its starting hitbox', () => {
    const state = arena();
    state.players.p1!.position.x = 2681;
    state.flames['3:1'] = { cell: { x: 3, y: 1 }, expiresAtTick: 10 };
    expect(step(state, { p1: { direction: 'left', placeBomb: false } }).state.players.p1!.alive).toBe(false);
  });
  it('resolves simultaneous final deaths as a draw and ignores later commands', () => {
    const state = arena();
    state.players.p2!.position = cellCenter({ x: 3, y: 1 });
    addBomb(state, 'test', { x: 1, y: 1 }, 1, 2);
    const result = step(state, {});
    expect(result.state.phase).toBe('finished');
    expect(result.state.result).toEqual({ winnerId: null, reason: 'draw' });
    expect(result.events.filter(event => event.type === 'player:eliminated')).toHaveLength(2);
    expect(step(result.state, { p1: { direction: 'down', placeBomb: true } })).toEqual({ state: result.state, events: [] });
  });
  it('awards the final survivor and frees exploded bomb capacity', () => {
    const state = arena();
    addBomb(state, 'test', { x: 1, y: 1 });
    const result = step(state, {});
    expect(result.state.result).toEqual({ winnerId: 'p2', reason: 'last-survivor' });
    expect(Object.values(result.state.bombs)).toHaveLength(0);
  });
  it('allows another placement after the owner’s old bomb has disappeared', () => {
    const state = arena();
    state.players.p1!.position = cellCenter({ x: 1, y: 9 });
    addBomb(state, 'old', { x: 3, y: 3 });
    const exploded = step(state, {}).state;
    const placed = step(exploded, { p1: { direction: null, placeBomb: true } });
    expect(Object.values(placed.state.bombs)).toHaveLength(1);
    expect(Object.values(placed.state.bombs)[0]!.cell).toEqual({ x: 1, y: 9 });
  });
});
