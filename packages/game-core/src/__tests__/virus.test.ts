import { describe, expect, it } from 'vitest';
import { cellCenter, ringPosition, step, type GameState } from '../index.js';
import { eliminate, openGame, run } from './fixtures.js';

/** Three players standing apart; tests move them where they need them. */
function arenaOf(...ids: string[]): GameState {
  const state = openGame(ids.length ? ids : ['p1', 'p2', 'p3']);
  const spots = [{ x: 3_500, y: 3_500 }, { x: 9_500, y: 3_500 }, { x: 3_500, y: 7_500 }, { x: 9_500, y: 7_500 }];
  Object.values(state.players).forEach((player, index) => { player.position = { ...spots[index]! }; });
  return state;
}

describe('virus pickup and slowdown', () => {
  it('infects whoever picks the skull up', () => {
    const state = arenaOf();
    state.powerUps['3:3'] = { cell: { x: 3, y: 3 }, kind: 'virus' };
    const result = step(state, {});
    expect(result.state.players.p1!.virus).toBe(true);
    expect(result.state.powerUps).toEqual({});
    expect(result.events).toContainEqual({ type: 'powerup:collected', tick: 1, playerId: 'p1', kind: 'virus' });
    expect(result.state.players.p2!.virus).toBe(false);
  });

  it('caps the carrier at the virus speed, even with Speed Ups', () => {
    const healthy = arenaOf();
    expect(step(healthy, { p1: { direction: 'right', placeBomb: false } }).state.players.p1!.position.x).toBe(3_590);
    const sick = arenaOf();
    sick.players.p1!.virus = true;
    expect(step(sick, { p1: { direction: 'right', placeBomb: false } }).state.players.p1!.position.x).toBe(3_560);
    sick.players.p1!.stats.speed = 120;
    expect(step(sick, { p1: { direction: 'right', placeBomb: false } }).state.players.p1!.position.x).toBe(3_560);
  });

  it('is permanent: no timer cures it', () => {
    const state = arenaOf();
    state.players.p1!.virus = true;
    const later = run(state, {}, 600);
    expect(later.players.p1!.virus).toBe(true);
  });
});

describe('contagion', () => {
  it('passes to whoever the carrier touches, and cures the carrier', () => {
    const state = arenaOf();
    state.players.p1!.virus = true;
    state.players.p2!.position = { x: 4_000, y: 3_500 };
    const result = step(state, {});
    expect(result.state.players.p2!.virus).toBe(true);
    expect(result.state.players.p1!.virus).toBe(false);
    expect(result.state.players.p3!.virus).toBe(false);
    expect(result.state.players.p1!.immuneUntilTick).toBe(61);
    expect(result.events).toContainEqual({ type: 'virus:transmitted', tick: 1, fromId: 'p1', toId: 'p2' });
  });

  it('needs the hitboxes to really overlap: touching edges do not count', () => {
    const state = arenaOf();
    state.players.p1!.virus = true;
    state.players.p2!.position = { x: 4_140, y: 3_500 };
    expect(step(state, {}).state.players.p2!.virus).toBe(false);
    state.players.p2!.position = { x: 4_139, y: 3_800 };
    expect(step(state, {}).state.players.p2!.virus).toBe(true);
  });

  it('does not bounce back during the cure immunity, then can', () => {
    let state = arenaOf();
    state.players.p1!.virus = true;
    state.players.p2!.position = { x: 4_000, y: 3_500 };
    state = run(state, {}, 60); // tick 60
    expect(state.players.p1!.virus).toBe(false);
    expect(state.players.p2!.virus).toBe(true);
    state = step(state, {}).state; // tick 61: the immunity is over
    expect(state.players.p1!.virus).toBe(true);
    expect(state.players.p2!.virus).toBe(false);
  });

  it('gives it to one player at most, the first by id, and never relays it within the same tick', () => {
    const crowd = arenaOf();
    crowd.players.p1!.virus = true;
    crowd.players.p2!.position = { x: 3_900, y: 3_500 };
    crowd.players.p3!.position = { x: 3_100, y: 3_500 };
    const first = step(crowd, {}).state;
    expect(first.players.p2!.virus).toBe(true);
    expect(first.players.p3!.virus).toBe(false);

    const chain = arenaOf();
    chain.players.p1!.virus = true;
    chain.players.p2!.position = { x: 4_000, y: 3_500 };
    chain.players.p3!.position = { x: 4_600, y: 3_500 };
    const one = step(chain, {}).state;
    expect([one.players.p1!.virus, one.players.p2!.virus, one.players.p3!.virus]).toEqual([false, true, false]);
    const two = step(one, {}).state;
    expect([two.players.p1!.virus, two.players.p2!.virus, two.players.p3!.virus]).toEqual([false, false, true]);
  });

  it('dies with its carrier, and a ship neither catches nor spreads it', () => {
    const state = arenaOf();
    state.players.p1!.virus = true;
    const dead = eliminate(state, 'p1').state;
    expect(dead.players.p1!.virus).toBe(false);

    const ship = arenaOf();
    ship.players.p1!.alive = false;
    ship.players.p1!.ghost = { ring: 1_000, hasBomb: true };
    ship.players.p1!.position = ringPosition(1_000, 13, 11);
    ship.players.p2!.virus = true;
    ship.players.p2!.position = { ...ship.players.p1!.position };
    expect(step(ship, {}).state.players.p1!.virus).toBe(false);
  });

  it('also reaches teammates', () => {
    const state = openGame(['a', 'b', 'c'], { a: 0, b: 0, c: 1 });
    state.players.a!.position = cellCenter({ x: 5, y: 5 });
    state.players.b!.position = { x: 5_300, y: 5_500 };
    state.players.c!.position = cellCenter({ x: 11, y: 9 });
    state.players.a!.virus = true;
    const result = step(state, {}).state;
    expect(result.players.b!.virus).toBe(true);
    expect(result.players.a!.virus).toBe(false);
  });
});
