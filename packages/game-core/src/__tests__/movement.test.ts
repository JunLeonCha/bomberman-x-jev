import { describe, expect, it } from 'vitest';
import { SLIDE_REACH, canOccupy, cellCenter, move, moveWithAssist, step, type Direction, type GameState } from '../index.js';
import { addBomb, arena } from './fixtures.js';

describe('continuous integer movement and swept collisions', () => {
  it.each([
    ['up', { x: 1500, y: 1410 }], ['down', { x: 1500, y: 1590 }],
    ['left', { x: 1410, y: 1500 }], ['right', { x: 1590, y: 1500 }],
  ] as const)('moves along one axis for %s', (direction, expected) => {
    const state = arena();
    expect(step(state, { p1: { direction, placeBomb: false } }).state.players.p1!.position).toEqual(expected);
  });
  it('uses a neutral command for missing players and does not mutate the input', () => {
    const state = arena(), before = structuredClone(state);
    const result = step(state, {});
    expect(state).toEqual(before);
    expect(result.state.players.p1!.position).toEqual(state.players.p1!.position);
    expect(result.state.tick).toBe(1);
  });
  it('clamps at the exact border wall contact point', () => {
    const state = arena();
    state.players.p1!.stats.speed = 1000;
    expect(move(state.players.p1!, 'left', state.map, {})).toEqual({ x: 1320, y: 1500 });
    expect(move(state.players.p1!, 'up', state.map, {})).toEqual({ x: 1500, y: 1320 });
  });
  it('cannot cross a crate even when the final position is clear', () => {
    const state = arena();
    state.map.tiles[1]![3] = 'crate';
    state.players.p1!.stats.speed = 8000;
    expect(move(state.players.p1!, 'right', state.map, {})).toEqual({ x: 2680, y: 1500 });
  });
  it('sweeps in negative directions as well', () => {
    const state = arena();
    state.map.tiles[1]![3] = 'wall';
    state.players.p1!.position = cellCenter({ x: 9, y: 1 });
    state.players.p1!.stats.speed = 8000;
    expect(move(state.players.p1!, 'left', state.map, {})).toEqual({ x: 4320, y: 1500 });
  });
  it('blocks a hitbox that overlaps the adjacent row rather than testing its center alone', () => {
    const state = arena();
    state.players.p1!.position = { x: 1500, y: 1900 };
    state.players.p1!.stats.speed = 900;
    expect(move(state.players.p1!, 'right', state.map, {})).toEqual({ x: 1680, y: 1900 });
  });
  it('allows tangent contact but rejects out-of-bounds and overlapping positions', () => {
    const state = arena();
    expect(canOccupy({ x: 1320, y: 1500 }, 640, state.map, {}, 'p1')).toBe(true);
    expect(canOccupy({ x: 1319, y: 1500 }, 640, state.map, {}, 'p1')).toBe(false);
    expect(canOccupy({ x: -100, y: 1500 }, 640, state.map, {}, 'p1')).toBe(false);
    expect(canOccupy(cellCenter({ x: 2, y: 2 }), 640, state.map, {}, 'p1')).toBe(false);
  });
  it('lets players overlap without blocking each other', () => {
    const state = arena();
    state.players.p2!.position = { x: 1590, y: 1500 };
    expect(step(state, { p1: { direction: 'right', placeBomb: false } }).state.players.p1!.position).toEqual(state.players.p2!.position);
  });
  it('does not move dead players', () => {
    const state = arena();
    state.players.p1!.alive = false;
    expect(step(state, { p1: { direction: 'right', placeBomb: true } }).state.players.p1!.position).toEqual({ x: 1500, y: 1500 });
  });
  it('keeps all positions integer through long input sequences', () => {
    let state = arena();
    const directions: Direction[] = ['down', 'up', 'right', 'left'];
    for (let tick = 0; tick < 400; tick++) {
      state = step(state, { p1: { direction: directions[tick % 4]!, placeBomb: false } }).state;
      expect(Number.isInteger(state.players.p1!.position.x)).toBe(true);
      expect(Number.isInteger(state.players.p1!.position.y)).toBe(true);
    }
  });
  it('permits only the owner to exit its fresh bomb and irrevocably prevents re-entry', () => {
    let state = arena();
    const bomb = addBomb(state, 'own', { x: 1, y: 1 }, 999);
    bomb.ownerCanExit = true;
    state.players.p2!.position = cellCenter({ x: 3, y: 1 });
    state.players.p2!.stats.speed = 2000;
    expect(move(state.players.p2!, 'left', state.map, state.bombs)).toEqual({ x: 2320, y: 1500 });
    for (let tick = 0; tick < 10; tick++) state = step(state, { p1: { direction: 'right', placeBomb: false } }).state;
    expect(state.players.p1!.position.x).toBe(2400);
    expect(state.bombs.own!.ownerCanExit).toBe(false);
    for (let tick = 0; tick < 10; tick++) state = step(state, { p1: { direction: 'left', placeBomb: false } }).state;
    expect(state.players.p1!.position.x).toBe(2320);
  });
});

describe('corner assist: turning a corner that is a few units off', () => {
  /** p1 hugs the left side of the pillar at cell (2,2), x just short of touching it. */
  function besideThePillar(y: number): GameState {
    const state = arena();
    state.players.p1!.position = { x: 1680, y };
    state.players.p1!.stats.speed = 90;
    return state;
  }
  const run = (state: GameState, command: { direction: Direction | null; secondary?: Direction | null }, ticks: number): GameState => {
    let current = state;
    for (let tick = 0; tick < ticks; tick++) current = step(current, { p1: { ...command, placeBomb: false } }).state;
    return current;
  };

  it('slides a player whose hitbox only clips the pillar onto the free lane, then lets them through', () => {
    const state = besideThePillar(1700); // 180 below the lane center: the hitbox clips row 2.
    expect(move(state.players.p1!, 'right', state.map, {})).toEqual({ x: 1680, y: 1700 });
    const first = step(state, { p1: { direction: 'right', placeBomb: false } }).state.players.p1!.position;
    expect(first).toEqual({ x: 1680, y: 1610 });
    // One nudge is enough: once the hitbox clears row 2 (y <= 1680) the corner no longer blocks.
    const final = run(state, { direction: 'right' }, 8).players.p1!.position;
    expect(final.y).toBeLessThanOrEqual(1680);
    expect(final.x).toBeGreaterThan(1680);
  });

  it('never overshoots the lane center, whatever the speed', () => {
    const state = besideThePillar(1700);
    state.players.p1!.stats.speed = 250; // more than the 200 left to the lane center
    expect(step(state, { p1: { direction: 'right', placeBomb: false } }).state.players.p1!.position).toEqual({ x: 1680, y: 1500 });
  });

  it('slides in the other direction too, and for vertical movement', () => {
    // Above the pillar at (2,2), moving down along column 1.7: the hitbox clips the pillar from the side.
    const below = arena();
    below.players.p1!.position = { x: 1700, y: 1680 };
    below.players.p1!.stats.speed = 90;
    expect(step(below, { p1: { direction: 'down', placeBomb: false } }).state.players.p1!.position).toEqual({ x: 1610, y: 1680 });
    // Mirror image: right of the pillar, moving left.
    const left = arena();
    left.players.p1!.position = { x: 3320, y: 1700 };
    left.players.p1!.stats.speed = 90;
    expect(step(left, { p1: { direction: 'left', placeBomb: false } }).state.players.p1!.position).toEqual({ x: 3320, y: 1610 });
  });

  it('stays blocked when the nearest lane is farther than the reach', () => {
    const state = besideThePillar(2300); // center inside the pillar row: the free lane is 800 away.
    expect(800).toBeGreaterThan(SLIDE_REACH);
    expect(step(state, { p1: { direction: 'right', placeBomb: false } }).state.players.p1!.position).toEqual({ x: 1680, y: 2300 });
  });

  it('stays blocked head-on against a wall, centered on its lane', () => {
    const state = besideThePillar(2500);
    expect(step(state, { p1: { direction: 'right', placeBomb: false } }).state.players.p1!.position).toEqual({ x: 1680, y: 2500 });
  });

  it('does not slide onto a lane that is blocked ahead as well', () => {
    const state = besideThePillar(1800);
    state.map.tiles[1]![2] = 'crate'; // the upper lane is closed too.
    expect(step(state, { p1: { direction: 'right', placeBomb: false } }).state.players.p1!.position).toEqual({ x: 1680, y: 1800 });
  });

  it('does not slide through a bomb: bombs block lanes like walls', () => {
    const state = besideThePillar(1700);
    // A bomb that does not go off yet: an exploding one would eliminate p1, who then continues as a ship on the border.
    addBomb(state, 'plug', { x: 2, y: 1 }, state.tick + 100);
    expect(step(state, { p1: { direction: 'right', placeBomb: false } }).state.players.p1!.position).toEqual({ x: 1680, y: 1700 });
  });
});

describe('diagonal presses: a secondary direction when the first goes nowhere', () => {
  const blocked = (): GameState => {
    const state = arena();
    state.players.p1!.position = { x: 1680, y: 2300 };
    state.players.p1!.stats.speed = 90;
    return state;
  };

  it('keeps going along the wall until the turn becomes possible, then turns', () => {
    let state = blocked();
    const first = step(state, { p1: { direction: 'right', secondary: 'up', placeBomb: false } }).state;
    expect(first.players.p1!.position).toEqual({ x: 1680, y: 2210 });
    expect(first.players.p1!.facing).toBe('up');
    for (let tick = 0; tick < 30; tick++) state = step(state, { p1: { direction: 'right', secondary: 'up', placeBomb: false } }).state;
    expect(state.players.p1!.position.y).toBeLessThanOrEqual(1680);
    expect(state.players.p1!.position.x).toBeGreaterThan(1680);
    expect(state.players.p1!.facing).toBe('right');
  });

  it('is ignored while the first direction can move', () => {
    const state = arena();
    const next = step(state, { p1: { direction: 'right', secondary: 'down', placeBomb: false } }).state.players.p1!.position;
    expect(next).toEqual({ x: 1590, y: 1500 });
  });

  it('is ignored when it is the exact opposite, and when it repeats the first', () => {
    const state = blocked();
    for (const secondary of ['left', 'right'] as const) {
      expect(step(state, { p1: { direction: 'right', secondary, placeBomb: false } }).state.players.p1!.position).toEqual({ x: 1680, y: 2300 });
    }
  });

  it('refuses unknown directions from the network', () => {
    const state = blocked();
    const command = { direction: 'right', secondary: 'diagonal', placeBomb: false } as never;
    expect(step(state, { p1: command }).state.players.p1!.position).toEqual({ x: 1680, y: 2300 });
  });

  it('cannot move a dead player, and keeps positions integer', () => {
    const state = blocked();
    state.players.p1!.alive = false;
    expect(moveWithAssist(state.players.p1!, 'right', 'up', state.map, {}).position).toEqual({ x: 1680, y: 2300 });
    let live = blocked();
    for (let tick = 0; tick < 120; tick++) {
      live = step(live, { p1: { direction: tick % 2 ? 'right' : 'down', secondary: tick % 3 ? 'up' : 'left', placeBomb: false } }).state;
      expect(Number.isInteger(live.players.p1!.position.x) && Number.isInteger(live.players.p1!.position.y)).toBe(true);
      expect(canOccupy(live.players.p1!.position, 640, live.map, live.bombs, 'p1')).toBe(true);
    }
  });
});
