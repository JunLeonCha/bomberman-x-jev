import { describe, expect, it } from 'vitest';
import { cellCenter, moveRing, nearestRing, ringDelta, ringLength, ringMoveDirection, ringOfCell, ringPosition, step, throwTarget, worldToCell, type Direction, type GameState } from '../index.js';
import { addBomb, eliminate, openGame, run } from './fixtures.js';

const W = 13, H = 11;

/** Three players so the match keeps going once p1 is a ship. */
function withShip(ring: number): GameState {
  const state = openGame(['p1', 'p2', 'p3']);
  state.players.p2!.position = cellCenter({ x: 11, y: 9 });
  state.players.p3!.position = cellCenter({ x: 11, y: 1 });
  const p1 = state.players.p1!;
  p1.alive = false;
  p1.ghost = { ring, hasBomb: true };
  p1.position = ringPosition(ring, W, H);
  return state;
}
const press = { p1: { direction: null, placeBomb: true } } as const;

describe('border ring geometry', () => {
  it('is the 44 border cells, walked clockwise from the top-left corner', () => {
    expect(ringLength(W, H)).toBe(44_000);
    expect(ringPosition(0, W, H)).toEqual({ x: 500, y: 500 });
    expect(ringPosition(12_000, W, H)).toEqual({ x: 12_500, y: 500 });
    expect(ringPosition(22_000, W, H)).toEqual({ x: 12_500, y: 10_500 });
    expect(ringPosition(34_000, W, H)).toEqual({ x: 500, y: 10_500 });
    expect(ringPosition(44_000, W, H)).toEqual({ x: 500, y: 500 });
  });

  it('maps every border cell to its place on the ring and back', () => {
    let seen = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const ring = ringOfCell({ x, y }, W, H);
      if (x > 0 && x < W - 1 && y > 0 && y < H - 1) { expect(ring).toBeNull(); continue; }
      seen++;
      expect(worldToCell(ringPosition(ring! % ringLength(W, H), W, H))).toEqual({ x, y });
    }
    expect(seen).toBe(44);
  });

  it('turns a key into a direction along the ring and stops at corners', () => {
    expect(ringMoveDirection(5_000, 1, W, H)).toBe('right');
    expect(ringMoveDirection(5_000, -1, W, H)).toBe('left');
    expect(ringMoveDirection(15_000, 1, W, H)).toBe('down');
    expect(ringMoveDirection(25_000, 1, W, H)).toBe('left');
    expect(ringMoveDirection(40_000, 1, W, H)).toBe('up');
    // On the top-right corner: down goes along the right side, left goes back along the top, the rest goes nowhere.
    expect(ringDelta(12_000, 'down', W, H)).toBe(1);
    expect(ringDelta(12_000, 'left', W, H)).toBe(-1);
    expect(ringDelta(12_000, 'right', W, H)).toBe(0);
    expect(ringDelta(12_000, 'up', W, H)).toBe(0);
    expect(ringDelta(5_000, 'up', W, H)).toBe(0);
    expect(moveRing(11_950, 1, 120, W, H)).toBe(12_000);
    expect(moveRing(12_000, 1, 120, W, H)).toBe(12_120);
    expect(moveRing(12_050, -1, 120, W, H)).toBe(12_000);
    expect(moveRing(0, -1, 120, W, H)).toBe(43_880);
    expect(moveRing(43_950, 1, 120, W, H)).toBe(0);
  });

  it('lands 3 cells inside the arena from any non-corner border cell', () => {
    expect(throwTarget({ x: 5, y: 0 }, W, H, 3)).toEqual({ x: 5, y: 3 });
    expect(throwTarget({ x: 5, y: 10 }, W, H, 3)).toEqual({ x: 5, y: 7 });
    expect(throwTarget({ x: 0, y: 5 }, W, H, 3)).toEqual({ x: 3, y: 5 });
    expect(throwTarget({ x: 12, y: 5 }, W, H, 3)).toEqual({ x: 9, y: 5 });
    for (const corner of [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 0, y: 10 }, { x: 12, y: 10 }]) expect(throwTarget(corner, W, H, 3)).toBeNull();
    expect(throwTarget({ x: 5, y: 5 }, W, H, 3)).toBeNull();
  });

  it('puts a dead player on the nearest edge', () => {
    expect(nearestRing({ x: 1_500, y: 1_500 }, W, H)).toBe(1_000);
    expect(ringPosition(nearestRing({ x: 6_500, y: 9_500 }, W, H), W, H)).toEqual({ x: 6_500, y: 10_500 });
    expect(ringPosition(nearestRing({ x: 11_500, y: 5_500 }, W, H), W, H)).toEqual({ x: 12_500, y: 5_500 });
  });
});

describe('the ship of an eliminated player', () => {
  it('appears on the border next to where the player died, holding a bomb', () => {
    const state = openGame(['p1', 'p2', 'p3']);
    state.players.p2!.position = cellCenter({ x: 11, y: 9 });
    state.players.p3!.position = cellCenter({ x: 11, y: 1 });
    state.players.p1!.position = cellCenter({ x: 6, y: 8 });
    const { state: after, events } = eliminate(state, 'p1');
    const ship = after.players.p1!;
    expect(ship.alive).toBe(false);
    expect(ship.ghost).toEqual({ ring: 28_000, hasBomb: true });
    expect(ship.position).toEqual({ x: 6_500, y: 10_500 });
    expect(events.filter(event => event.type === 'player:eliminated')).toHaveLength(1);
    expect(after.phase).toBe('playing');
  });

  it('never leaves the border, whatever it is told', () => {
    let state = withShip(5_000);
    const keys: (Direction | null)[] = ['up', 'right', 'down', 'left', null];
    for (let index = 0; index < 400; index++) {
      const primary = keys[(index * 7 + (index >> 3)) % keys.length]!;
      const secondary = keys[(index * 3 + 1) % keys.length]!;
      state = step(state, { p1: { direction: primary, secondary, placeBomb: false } }).state;
      const { x, y } = state.players.p1!.position;
      const onBorder = x === 500 || x === 12_500 || y === 500 || y === 10_500;
      expect(onBorder, `tick ${index}: ${x},${y}`).toBe(true);
      expect(x).toBeGreaterThanOrEqual(500); expect(x).toBeLessThanOrEqual(12_500);
      expect(y).toBeGreaterThanOrEqual(500); expect(y).toBeLessThanOrEqual(10_500);
    }
  });

  it('follows the held key along an edge and waits at the corner for the turn', () => {
    let state = withShip(11_000);
    state = run(state, { p1: { direction: 'right', placeBomb: false } }, 20);
    expect(state.players.p1!.position).toEqual({ x: 12_500, y: 500 });
    state = run(state, { p1: { direction: 'right', placeBomb: false } }, 5);
    expect(state.players.p1!.position).toEqual({ x: 12_500, y: 500 });
    state = run(state, { p1: { direction: 'down', placeBomb: false } }, 2);
    expect(state.players.p1!.position).toEqual({ x: 12_500, y: 740 });
  });

  it('throws a lob over three cells: it flies 15 ticks, then lands as a normal bomb with a 60-tick fuse', () => {
    let state = withShip(5_000);
    state.map.tiles[2]![5] = 'crate'; // lobs fly over crates
    const thrown = step(state, press);
    state = thrown.state;
    expect(thrown.events).toContainEqual({ type: 'ghost:thrown', tick: 1, bombId: 'test-match:1:p1:ghost', playerId: 'p1', from: { x: 5, y: 0 }, aimed: { x: 5, y: 3 }, target: { x: 5, y: 3 } });
    const lob = Object.values(state.lobs)[0]!;
    expect(lob).toMatchObject({ ownerId: 'p1', aimed: { x: 5, y: 3 }, target: { x: 5, y: 3 }, launchedAtTick: 1, landAtTick: 16, explodeAtTick: 76, blastRange: 2 });
    expect(state.players.p1!.ghost!.hasBomb).toBe(false);
    state = run(state, {}, 14); // tick 15
    expect(Object.keys(state.bombs)).toHaveLength(0);
    const landed = step(state, {});
    state = landed.state;
    expect(state.tick).toBe(16);
    expect(Object.keys(state.lobs)).toHaveLength(0);
    const bomb = Object.values(state.bombs)[0]!;
    expect(bomb).toMatchObject({ ownerId: 'p1', cell: { x: 5, y: 3 }, placedAtTick: 16, explodeAtTick: 76, blastRange: 2, ownerCanExit: false });
    expect(landed.events).toContainEqual({ type: 'bomb:placed', tick: 16, bombId: bomb.id, playerId: 'p1' });
  });

  it('throws inward from each side of the arena', () => {
    const cases: [number, { x: number; y: number }][] = [[17_000, { x: 9, y: 5 }], [29_000, { x: 5, y: 7 }], [39_000, { x: 3, y: 5 }]];
    for (const [ring, target] of cases) {
      const state = step(withShip(ring), press).state;
      expect(Object.values(state.lobs)[0]!.target).toEqual(target);
    }
  });

  it('cannot throw from a corner', () => {
    for (const ring of [0, 12_000, 22_000, 34_000]) {
      const state = step(withShip(ring), press).state;
      expect(state.lobs).toEqual({});
      expect(state.players.p1!.ghost!.hasBomb).toBe(true);
    }
  });

  it('bounces off a wall, a crate or a bomb and lands on the free cell before it', () => {
    const lands = (setup: (state: GameState) => void): { aimed: unknown; target: unknown } | null => {
      const state = withShip(5_000);
      setup(state);
      const lob = Object.values(step(state, press).state.lobs)[0];
      return lob ? { aimed: lob.aimed, target: lob.target } : null;
    };
    expect(lands(state => { state.map.tiles[3]![5] = 'wall'; })).toEqual({ aimed: { x: 5, y: 3 }, target: { x: 5, y: 2 } });
    expect(lands(state => { state.map.tiles[3]![5] = 'crate'; })).toEqual({ aimed: { x: 5, y: 3 }, target: { x: 5, y: 2 } });
    expect(lands(state => { addBomb(state, 'b', { x: 5, y: 3 }, 50); })).toEqual({ aimed: { x: 5, y: 3 }, target: { x: 5, y: 2 } });
    // It keeps rolling back until something is free.
    expect(lands(state => { state.map.tiles[3]![5] = 'wall'; state.map.tiles[2]![5] = 'wall'; })).toEqual({ aimed: { x: 5, y: 3 }, target: { x: 5, y: 1 } });
    expect(lands(state => { state.map.tiles[3]![5] = 'wall'; addBomb(state, 'b', { x: 5, y: 2 }, 50); })).toEqual({ aimed: { x: 5, y: 3 }, target: { x: 5, y: 1 } });
  });

  it('keeps the bomb when everything between the ship and the target is closed', () => {
    const state = withShip(5_000);
    for (const y of [1, 2, 3]) state.map.tiles[y]![5] = 'wall';
    const after = step(state, press).state;
    expect(after.lobs).toEqual({});
    expect(after.players.p1!.ghost!.hasBomb).toBe(true);
  });

  it('cannot throw without a bomb in hand, and has it back the moment the previous bomb explodes', () => {
    let state = step(withShip(5_000), press).state; // thrown at tick 1, lands at 16, explodes at 76
    expect(state.players.p1!.ghost).toEqual({ ring: 5_000, hasBomb: false });
    state = run(state, { p1: { direction: 'right', placeBomb: false } }, 20);
    state = step(state, { p1: { direction: null, placeBomb: true } }).state;
    expect(Object.keys(state.lobs)).toHaveLength(0);
    while (state.tick < 75) state = step(state, {}).state;
    expect(state.players.p1!.ghost!.hasBomb).toBe(false);
    state = step(state, {}).state; // tick 76: the bomb explodes
    expect(state.bombs).toEqual({});
    expect(state.players.p1!.ghost!.hasBomb).toBe(true);
    const second = step(state, { p1: { direction: null, placeBomb: true } }).state;
    expect(Object.keys(second.lobs)).toHaveLength(1);
  });

  it('gets the bomb back at once when another explosion sets it off early, or when it is lost', () => {
    let state = step(withShip(5_000), press).state;
    state = run(state, {}, 15); // landed on (5,3)
    state.bombs.other = { id: 'other', ownerId: 'p2', cell: { x: 5, y: 5 }, placedAtTick: 0, explodeAtTick: state.tick + 3, blastRange: 2, ownerCanExit: false };
    expect(state.players.p1!.ghost!.hasBomb).toBe(false);
    state = run(state, {}, 3);
    expect(state.bombs).toEqual({});
    expect(state.players.p1!.ghost!.hasBomb).toBe(true);

    let lost = step(withShip(5_000), press).state;
    for (const y of [1, 2, 3]) lost.map.tiles[y]![5] = 'wall';
    lost = run(lost, {}, 15);
    expect(lost.bombs).toEqual({});
    expect(lost.players.p1!.ghost!.hasBomb).toBe(true);
  });

  it('bounces back during the flight too when the landing cell gets closed or taken', () => {
    let closed = step(withShip(5_000), press).state;
    closed.map.tiles[3]![5] = 'wall';
    closed = run(closed, {}, 15);
    expect(Object.values(closed.bombs).map(bomb => bomb.cell)).toEqual([{ x: 5, y: 2 }]);
    expect(closed.lobs).toEqual({});

    let taken = step(withShip(5_000), press).state;
    addBomb(taken, 'other', { x: 5, y: 3 }, 500);
    taken = run(taken, {}, 15);
    expect(Object.values(taken.bombs).map(bomb => `${bomb.id.endsWith(':ghost') ? 'ghost' : bomb.id}@${bomb.cell.x}:${bomb.cell.y}`).sort()).toEqual(['ghost@5:2', 'other@5:3']);
  });

  it('does not hurt the player it lands on, and the bomb blocks others like any bomb', () => {
    let state = withShip(5_000);
    state.players.p2!.position = cellCenter({ x: 5, y: 3 });
    state = run(step(state, press).state, {}, 15);
    expect(Object.keys(state.bombs)).toHaveLength(1);
    expect(state.players.p2!.alive).toBe(true);
  });

  it('kills with its explosion, and the survivors keep playing until one is left', () => {
    let state = withShip(5_000);
    state.players.p2!.position = cellCenter({ x: 5, y: 4 });
    state = step(state, press).state;
    state = run(state, {}, 74); // tick 75: one before the explosion
    expect(state.players.p2!.alive).toBe(true);
    const boom = step(state, {});
    expect(boom.state.tick).toBe(76);
    expect(boom.state.players.p2!.alive).toBe(false);
    expect(boom.state.phase).toBe('finished');
    expect(boom.state.result).toEqual({ winnerId: 'p3', reason: 'last-survivor' });
  });

  it('is never harmed, never counted as a survivor, and cannot be eliminated twice', () => {
    let state = withShip(5_000);
    const eliminations: string[] = [];
    for (let index = 0; index < 120; index++) {
      const result = step(state, { p1: { direction: 'right', placeBomb: false } });
      state = result.state;
      for (const event of result.events) if (event.type === 'player:eliminated') eliminations.push(event.playerId);
    }
    expect(eliminations).toEqual([]);
    expect(state.phase).toBe('playing');
    expect(state.players.p1!.alive).toBe(false);
  });

  it('ends a duel when one of the two dies even though the loser flies on', () => {
    const state = openGame(['p1', 'p2']);
    state.players.p2!.position = cellCenter({ x: 11, y: 9 });
    const result = eliminate(state, 'p1');
    expect(result.state.phase).toBe('finished');
    expect(result.state.result).toEqual({ winnerId: 'p2', reason: 'last-survivor' });
    expect(result.state.players.p1!.ghost).not.toBeNull();
  });

  it('replays identically from the same commands', () => {
    const script = (): GameState => {
      let state = withShip(5_000);
      for (let index = 0; index < 200; index++) {
        state = step(state, { p1: { direction: index % 40 < 20 ? 'right' : 'left', placeBomb: index % 31 === 0 } }).state;
      }
      return state;
    };
    expect(JSON.stringify(script())).toBe(JSON.stringify(script()));
  });
});
