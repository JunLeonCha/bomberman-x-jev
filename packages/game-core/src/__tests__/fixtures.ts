import { DEFAULT_CONFIG, cellCenter, cellKey, createGame, step, worldToCell, type BombState, type GameConfig, type GameEvent, type GameState, type GridPosition, type PlayerCommands } from '../index.js';

export function arena(config: GameConfig = DEFAULT_CONFIG): GameState {
  const state = createGame(config, 42, ['p1', 'p2'], 'test-match');
  for (let y = 1; y < state.map.height - 1; y++) for (let x = 1; x < state.map.width - 1; x++) {
    if (state.map.tiles[y]![x] !== 'wall') state.map.tiles[y]![x] = 'floor';
  }
  state.hiddenPowerUps = {};
  // Keep an uninvolved survivor far from small test explosions.
  state.players.p2!.position = cellCenter({ x: 11, y: 9 });
  return state;
}

export function addBomb(state: GameState, id: string, cell: GridPosition, explodeAtTick = state.tick + 1, blastRange = 2): BombState {
  const bomb: BombState = { id, ownerId: 'p1', cell, placedAtTick: state.tick, explodeAtTick, blastRange, ownerCanExit: false };
  state.bombs[id] = bomb;
  return bomb;
}

/** Open arena (no crates, nothing hidden) for any number of players, optionally in teams. */
export function openGame(players: string[], teams?: Record<string, number>, config: GameConfig = DEFAULT_CONFIG): GameState {
  const state = createGame(config, 42, players, 'test-match', teams);
  for (let y = 1; y < state.map.height - 1; y++) for (let x = 1; x < state.map.width - 1; x++) {
    if (state.map.tiles[y]![x] !== 'wall') state.map.tiles[y]![x] = 'floor';
  }
  state.hiddenPowerUps = {};
  return state;
}

/** Puts a lethal flame under a player for two ticks and steps once: the player is eliminated on that tick. */
export function eliminate(state: GameState, id: string): { state: GameState; events: GameEvent[] } {
  const cell = worldToCell(state.players[id]!.position);
  state.flames[cellKey(cell)] = { cell, expiresAtTick: state.tick + 2, ownerIds: [id] };
  return step(state, {});
}

/** Several ticks with the same commands. */
export function run(state: GameState, commands: PlayerCommands, ticks: number): GameState {
  let current = state;
  for (let index = 0; index < ticks; index++) current = step(current, commands).state;
  return current;
}
