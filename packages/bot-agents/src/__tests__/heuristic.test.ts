import { describe, expect, it } from 'vitest';
import { cellCenter, createGame, DEFAULT_CONFIG, MAP_LAYOUT_IDS, step, worldToCell, type GameState } from '@bomberman/game-core';
import { toPublicSnapshot } from '@bomberman/protocol';
import { ARCHETYPES, blastCells, buildDangerMap, createPersonality, dangerous, distancesToCenter, drawBots, HeuristicBot, validCommand } from '../index';

function emptyState(): GameState {
  return createGame({ ...structuredClone(DEFAULT_CONFIG), crateDensity: 0 }, 42, ['a', 'b'], 'test');
}

describe('public danger map', () => {
  it('includes the first crate and excludes everything beyond it and fixed walls', () => {
    const state = emptyState();
    state.map.tiles[1]![3] = 'crate';
    const cells = blastCells(toPublicSnapshot(state), { x: 1, y: 1 }, 6);
    expect(cells).toContainEqual({ x: 3, y: 1 });
    expect(cells).not.toContainEqual({ x: 4, y: 1 });
    expect(cells).not.toContainEqual({ x: 0, y: 1 });
  });

  it('propagates earlier chain-reaction deadlines through multiple bombs', () => {
    const snapshot = toPublicSnapshot(emptyState());
    snapshot.bombs = [
      { id: 'one', ownerId: 'a', cell: { x: 1, y: 1 }, placedAtTick: 0, explodeAtTick: 10, blastRange: 2 },
      { id: 'two', ownerId: 'b', cell: { x: 3, y: 1 }, placedAtTick: 0, explodeAtTick: 60, blastRange: 2 },
      { id: 'three', ownerId: 'b', cell: { x: 5, y: 1 }, placedAtTick: 0, explodeAtTick: 70, blastRange: 2 },
    ];
    const danger = buildDangerMap(snapshot);
    expect(dangerous(danger, { x: 7, y: 1 }, 9)).toBe(false);
    expect(dangerous(danger, { x: 7, y: 1 }, 10)).toBe(true);
    expect(dangerous(danger, { x: 7, y: 1 }, 25)).toBe(false);
  });

  it('marks warned collapse cells unsafe even without a bomb', () => {
    const snapshot = toPublicSnapshot(emptyState());
    snapshot.suddenDeath.warnedCells = [{ x: 1, y: 1 }];
    expect(dangerous(buildDangerMap(snapshot), { x: 1, y: 1 }, 200)).toBe(true);
  });
});

describe('heuristic policy', () => {
  it('uses the common valid command contract and ignores eliminated players', () => {
    const state = emptyState();
    state.players.a!.alive = false;
    expect(new HeuristicBot().decide({ tick: 0, selfId: 'a', snapshot: toPublicSnapshot(state) }))
      .toEqual({ direction: null, placeBomb: false });
  });

  it('does not place a useful bomb without a route outside its future blast', () => {
    const state = emptyState();
    for (let y = 1; y < 10; y++) for (let x = 1; x < 12; x++) state.map.tiles[y]![x] = 'wall';
    state.map.tiles[1]![1] = 'floor';
    state.map.tiles[1]![2] = 'floor';
    state.map.tiles[1]![3] = 'crate';
    const command = new HeuristicBot().decide({ tick: 0, selfId: 'a', snapshot: toPublicSnapshot(state) });
    expect(command.placeBomb).toBe(false);
  });

  it('farms a crate and escapes its own bomb with fluid movement', () => {
    let state = emptyState();
    state.map.tiles[1]![3] = 'crate';
    const bot = new HeuristicBot();
    const initial = bot.decide({ tick: 0, selfId: 'a', snapshot: toPublicSnapshot(state) });
    expect(initial.placeBomb).toBe(true);
    state = step(state, { a: initial }).state;
    let destroyed = 0;
    for (let index = 0; index < 85 && state.phase === 'playing'; index++) {
      const command = bot.decide({ tick: state.tick, selfId: 'a', snapshot: toPublicSnapshot(state) });
      expect(validCommand(command)).toBe(true);
      const result = step(state, { a: command });
      destroyed += result.events.filter(event => event.type === 'crate:destroyed').length;
      state = result.state;
    }
    expect(destroyed).toBeGreaterThan(0);
    expect(state.players.a!.alive).toBe(true);
  });

  it('produces identical command streams for the same bot seed and observations', () => {
    let state = createGame(DEFAULT_CONFIG, 76, ['a', 'b'], 'determinism');
    const first = new HeuristicBot({ seed: 9 });
    const second = new HeuristicBot({ seed: 9 });
    for (let index = 0; index < 180 && state.phase === 'playing'; index++) {
      const observation = { tick: state.tick, selfId: 'a', snapshot: toPublicSnapshot(state) };
      const command = first.decide(structuredClone(observation));
      expect(second.decide(structuredClone(observation))).toEqual(command);
      state = step(state, { a: command }).state;
    }
  });

  it('walks to a crate far beyond its immediate surroundings', () => {
    const state = emptyState();
    state.map.tiles[9]![9] = 'crate';
    const start = { ...state.players.a!.position };
    // Only crates interest this bot, so the opponent cannot explain the trip.
    const personality = { ...createPersonality('farmer', 3), hunt: 0, moods: { hunt: 0, farm: 1, loot: 0, roam: 0 }, eagerness: 1 };
    const final = play(state, { a: new HeuristicBot({ seed: 3, personality }) }, 450);
    expect(final.players.a!.position).not.toEqual(start);
    expect(final.map.tiles[9]![9]).toBe('floor');
  });

  it('goes around through the door when the arena closes, not to the wall nearest the middle', () => {
    const state = createGame({ ...DEFAULT_CONFIG, mapLayout: 'serpent', crateDensity: 0 }, 42, ['a', 'b'], 'closing');
    state.tick = DEFAULT_CONFIG.suddenDeath.startTick - 300;
    state.players.a!.position = cellCenter({ x: 5, y: 1 });
    state.players.b!.position = cellCenter({ x: 5, y: 9 });
    const final = play(state, { a: new HeuristicBot({ seed: 6 }) }, 280);
    expect(worldToCell(final.players.a!.position).y).toBeGreaterThan(3);
  });

  it('measures the way to the middle on foot, around walls', () => {
    const snapshot = toPublicSnapshot(createGame({ ...DEFAULT_CONFIG, mapLayout: 'serpent', crateDensity: 0 }, 42, ['a', 'b'], 'walk'));
    const distances = distancesToCenter(snapshot);
    expect(distances.get('6:5')).toBe(0);
    // (5,2) is three cells from the middle in a straight line, but a wall stands in between.
    expect(distances.get('5:2')).toBeGreaterThan(10);
    expect(distances.has('5:3')).toBe(false);
  });

  it('hunts an opponent when no crate is left instead of standing still', () => {
    const state = emptyState();
    const distance = (game: GameState): number => Math.abs(game.players.a!.position.x - game.players.b!.position.x) + Math.abs(game.players.a!.position.y - game.players.b!.position.y);
    const before = distance(state);
    const later = play(state, { a: new HeuristicBot({ seed: 1 }), b: new HeuristicBot({ seed: 2 }) }, 150);
    expect(later.tick).toBe(150);
    expect(distance(later)).toBeLessThan(before);
  });

  it('abandons a step when a bomb lands on it rather than pushing against the bomb', () => {
    let state = emptyState();
    const bot = new HeuristicBot({ seed: 4 });
    const first = bot.decide({ tick: 0, selfId: 'a', snapshot: toPublicSnapshot(state) });
    expect(first.direction).not.toBeNull();
    state = step(state, { a: first }).state;
    const ahead = first.direction === 'right' ? { x: 2, y: 1 } : { x: 1, y: 2 };
    const snapshot = toPublicSnapshot(state);
    snapshot.bombs = [{ id: 'dropped', ownerId: 'b', cell: ahead, placedAtTick: 0, explodeAtTick: 60, blastRange: 1 }];
    expect(bot.decide({ tick: state.tick, selfId: 'a', snapshot }).direction).not.toBe(first.direction);
  });

  it('never stays frozen for long, on any map, with any line-up', () => {
    for (const mapLayout of MAP_LAYOUT_IDS) for (const seed of [11, 48]) {
      const ids = ['a', 'b', 'c', 'd'];
      let state = createGame({ ...DEFAULT_CONFIG, mapLayout }, seed, ids, `frozen-${mapLayout}-${seed}`);
      const bots = drawBots(4, seed * 3 + 1).map(draw => new HeuristicBot(draw));
      const still = ids.map(() => 0);
      let longest = 0;
      let previous = ids.map(id => ({ ...state.players[id]!.position }));
      for (let tick = 0; tick < 1800 && state.phase === 'playing'; tick++) {
        const snapshot = toPublicSnapshot(state);
        state = step(state, Object.fromEntries(ids.map((id, index) => [id, bots[index]!.decide({ tick: state.tick, selfId: id, snapshot })]))).state;
        ids.forEach((id, index) => {
          const { position, alive } = state.players[id]!;
          still[index] = alive && position.x === previous[index]!.x && position.y === previous[index]!.y ? still[index]! + 1 : 0;
          longest = Math.max(longest, still[index]!);
        });
        previous = ids.map(id => ({ ...state.players[id]!.position }));
      }
      // Waiting out a bomb takes up to its fuse plus its flames; 5 s means something is wrong.
      expect(longest, `${mapLayout}/${seed}`).toBeLessThan(150);
    }
  }, 60_000);
});

describe('bot variety', () => {
  it('deals different ways of thinking within one match', () => {
    const line = drawBots(4, 123).map(draw => draw.personality.archetype);
    expect(new Set(line).size).toBe(4);
    for (const archetype of line) expect(ARCHETYPES).toContain(archetype);
  });

  it('changes the line-up with the seed, and repeats it for the same seed', () => {
    expect(drawBots(4, 5)).toEqual(drawBots(4, 5));
    const lineUps = new Set(Array.from({ length: 12 }, (_, seed) => drawBots(4, seed).map(draw => draw.personality.archetype).join()));
    expect(lineUps.size).toBeGreaterThan(3);
  });

  it('makes two bots of the same archetype different individuals', () => {
    expect(createPersonality('hunter', 1)).not.toEqual(createPersonality('hunter', 2));
    expect(createPersonality('hunter', 1).archetype).toBe('hunter');
  });

  it('plays the same map and spawns differently from one match to the next', () => {
    const endings = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) {
      const bots = drawBots(4, seed).map(draw => new HeuristicBot(draw));
      const ids = ['a', 'b', 'c', 'd'];
      let state = createGame(DEFAULT_CONFIG, 42, ids, 'same-map');
      for (let tick = 0; tick < 300 && state.phase === 'playing'; tick++) {
        const snapshot = toPublicSnapshot(state);
        state = step(state, Object.fromEntries(ids.map((id, index) => [id, bots[index]!.decide({ tick: state.tick, selfId: id, snapshot })]))).state;
      }
      endings.add(JSON.stringify(Object.values(state.players).map(player => player.position)));
    }
    expect(endings.size).toBeGreaterThan(4);
  });
});

function play(start: GameState, bots: Record<string, HeuristicBot>, ticks: number): GameState {
  let state = start;
  for (let tick = 0; tick < ticks && state.phase === 'playing'; tick++) {
    const snapshot = toPublicSnapshot(state);
    state = step(state, Object.fromEntries(Object.entries(bots).map(([id, bot]) => [id, bot.decide({ tick: state.tick, selfId: id, snapshot })]))).state;
  }
  return state;
}
