import { describe, expect, it } from 'vitest';
import { cellCenter, createGame, DEFAULT_CONFIG, ringPosition, step, worldToCell, type GameCommand, type GameEvent, type GameState } from '@bomberman/game-core';
import { toPublicSnapshot } from '@bomberman/protocol';
import { buildDangerMap, createPersonality, dangerous, HeuristicBot, validCommand } from '../index';

/** Open arena without crates, so bots have nothing to do but fight. */
function open(ids: string[], teams?: Record<string, number>): GameState {
  const state = createGame({ ...structuredClone(DEFAULT_CONFIG), crateDensity: 0 }, 42, ids, 'ship-test', teams);
  return state;
}

function turnIntoShip(state: GameState, id: string, ring: number): void {
  const player = state.players[id]!;
  player.alive = false;
  player.ghost = { ring, hasBomb: true };
  player.position = ringPosition(ring, 13, 11);
}

/** Plays `ticks` with the given bots driving the given players, and everyone else standing still. */
function play(start: GameState, bots: Record<string, HeuristicBot>, ticks: number, onStep?: (events: GameEvent[], commands: Record<string, GameCommand>) => void): GameState {
  let state = start;
  for (let tick = 0; tick < ticks && state.phase === 'playing'; tick++) {
    const snapshot = toPublicSnapshot(state);
    const commands = Object.fromEntries(Object.entries(bots).map(([id, bot]) => [id, bot.decide({ tick: state.tick, selfId: id, snapshot })]));
    const result = step(state, commands);
    onStep?.(result.events, commands);
    state = result.state;
  }
  return state;
}

describe('bots piloting their ship', () => {
  it('flies along the border and throws bombs at opponents, with valid commands only', () => {
    const state = open(['ship', 'target', 'other']);
    state.players.target!.position = cellCenter({ x: 5, y: 5 });
    state.players.other!.position = cellCenter({ x: 11, y: 9 });
    turnIntoShip(state, 'ship', 3_000);
    const throws: GameEvent[] = [];
    let valid = true;
    const final = play(state, { ship: new HeuristicBot({ seed: 5 }) }, 900, (events, commands) => {
      valid &&= validCommand(commands.ship);
      throws.push(...events.filter(event => event.type === 'ghost:thrown'));
    });
    expect(valid).toBe(true);
    expect(throws.length).toBeGreaterThan(0);
    // Whatever it threw never left the border: the ship only ever stands on it.
    const { x, y } = final.players.ship!.position;
    expect(x === 500 || x === 12_500 || y === 500 || y === 10_500).toBe(true);
    // Stationary targets do not survive a pilot with 15 seconds.
    expect(Object.values(final.players).filter(player => player.alive).length).toBeLessThan(2);
  });

  it('aims where its bomb lands next to an opponent', () => {
    const state = open(['ship', 'target', 'other']);
    state.players.target!.position = cellCenter({ x: 5, y: 5 });
    state.players.other!.position = cellCenter({ x: 11, y: 9 });
    turnIntoShip(state, 'ship', 5_000);
    const landings: { x: number; y: number }[] = [];
    play(state, { ship: new HeuristicBot({ seed: 8 }) }, 400, events => {
      for (const event of events) if (event.type === 'ghost:thrown') landings.push(event.target);
    });
    expect(landings.length).toBeGreaterThan(0);
    const [first] = landings;
    const near = [{ x: 5, y: 5 }, { x: 11, y: 9 }].some(enemy => (first!.x === enemy.x || first!.y === enemy.y) && Math.abs(first!.x - enemy.x) + Math.abs(first!.y - enemy.y) <= 2);
    expect(near).toBe(true);
  });

  it('never bombs a teammate, even when the opponent stands next to them', () => {
    const state = open(['ship', 'mate', 'enemy'], { ship: 0, mate: 0, enemy: 1 });
    state.players.mate!.position = cellCenter({ x: 5, y: 5 });
    state.players.enemy!.position = cellCenter({ x: 6, y: 5 });
    turnIntoShip(state, 'ship', 5_000);
    const final = play(state, { ship: new HeuristicBot({ seed: 2 }) }, 1_200);
    // Whatever lands is never close enough to a teammate to hurt them while the opponent stays put.
    expect(final.players.mate!.alive).toBe(true);
  });

  it('does nothing without a bomb in hand besides repositioning', () => {
    const state = open(['ship', 'target', 'other']);
    state.players.target!.position = cellCenter({ x: 5, y: 5 });
    state.players.other!.position = cellCenter({ x: 11, y: 9 });
    turnIntoShip(state, 'ship', 5_000);
    // Its previous bomb is still ticking, far from everybody, and goes off at tick 40.
    state.players.ship!.ghost!.hasBomb = false;
    state.bombs['old:ghost'] = { id: 'old:ghost', ownerId: 'ship', cell: { x: 9, y: 5 }, placedAtTick: 0, explodeAtTick: 40, blastRange: 2, ownerCanExit: false };
    const throwTicks: number[] = [];
    play(state, { ship: new HeuristicBot({ seed: 8 }) }, 300, events => {
      for (const event of events) if (event.type === 'ghost:thrown') throwTicks.push(event.tick);
    });
    expect(throwTicks.length).toBeGreaterThan(0);
    expect(Math.min(...throwTicks)).toBeGreaterThanOrEqual(41);
  });
});

describe('what bots see of bombs in the air and of the virus', () => {
  it('treats the landing cell of a thrown bomb as dangerous from the moment it explodes', () => {
    const state = open(['a', 'b']);
    state.lobs.shot = { id: 'shot', ownerId: 'b', from: { x: 5, y: 0 }, aimed: { x: 5, y: 3 }, target: { x: 5, y: 3 }, launchedAtTick: 0, landAtTick: 15, explodeAtTick: 75, blastRange: 2 };
    const danger = buildDangerMap(toPublicSnapshot(state));
    expect(dangerous(danger, { x: 5, y: 3 }, 74)).toBe(false);
    expect(dangerous(danger, { x: 5, y: 3 }, 75)).toBe(true);
    expect(dangerous(danger, { x: 5, y: 1 }, 80)).toBe(true);
    expect(dangerous(danger, { x: 8, y: 3 }, 80)).toBe(false);
  });

  it('walks around skulls on the floor, but not around other items', () => {
    const state = open(['a', 'b']);
    state.powerUps['3:3'] = { cell: { x: 3, y: 3 }, kind: 'virus' };
    state.powerUps['5:3'] = { cell: { x: 5, y: 3 }, kind: 'fire-up' };
    const danger = buildDangerMap(toPublicSnapshot(state));
    expect(dangerous(danger, { x: 3, y: 3 }, 500)).toBe(true);
    expect(dangerous(danger, { x: 5, y: 3 }, 500)).toBe(false);
  });
});

describe('bots with the virus', () => {
  it('goes and touches somebody to pass it on', () => {
    const state = open(['sick', 'healthy']);
    state.players.sick!.virus = true;
    state.players.healthy!.position = cellCenter({ x: 11, y: 9 });
    const passive = { ...createPersonality('hunter', 1), eagerness: 0 }; // no bombs: only the chase is observed
    let transmitted = false;
    play(state, { sick: new HeuristicBot({ seed: 1, personality: passive }) }, 1_200, events => {
      transmitted ||= events.some(event => event.type === 'virus:transmitted');
    });
    expect(transmitted).toBe(true);
  });

  it('does not walk onto a carrier it could avoid', () => {
    const state = open(['clean', 'sick']);
    state.players.sick!.virus = true;
    state.players.sick!.position = cellCenter({ x: 11, y: 9 });
    const passive = { ...createPersonality('hunter', 3), eagerness: 0 };
    let infected = false;
    play(state, { clean: new HeuristicBot({ seed: 3, personality: passive }) }, 600, () => undefined);
    // The carrier never moves, so the clean bot can only get infected by walking into it.
    const final = play(state, { clean: new HeuristicBot({ seed: 3, personality: passive }) }, 600, events => {
      infected ||= events.some(event => event.type === 'virus:transmitted');
    });
    expect(infected).toBe(false);
    expect(worldToCell(final.players.clean!.position)).not.toEqual({ x: 11, y: 9 });
  });
});
