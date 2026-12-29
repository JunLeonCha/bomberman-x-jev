import { cellKey, overlapsCell } from '../map/coordinates.js';
import { mulberry32 } from '../map/generate-map.js';
import { nearestRing, ringPosition } from './ghosts.js';
import { warnedCells } from './sudden-death.js';
import type { GameEvent, GameState, GridPosition, PlayerState, PowerUpKind } from '../types/index.js';

/** Independent stream per death: same seed, tick and player always scatter the same way, and nothing else does. */
function dropRandom(state: Readonly<GameState>, playerId: string): () => number {
  let hash = (state.seed ^ Math.imul(state.tick + 1, 0x9e3779b1)) >>> 0;
  for (let index = 0; index < playerId.length; index++) hash = Math.imul(hash ^ playerId.charCodeAt(index), 0x01000193) >>> 0;
  return mulberry32(hash);
}

/** Open floor where an item can lie: nothing on it, no fire, no player standing on it, not about to collapse. */
function freeCells(state: Readonly<GameState>): GridPosition[] {
  const taken = new Set<string>([
    ...Object.keys(state.powerUps), ...Object.keys(state.pendingPowerUps), ...Object.keys(state.flames),
    ...Object.values(state.bombs).map(bomb => cellKey(bomb.cell)),
    ...Object.values(state.lobs).map(lob => cellKey(lob.target)),
    ...warnedCells(state).map(cellKey),
  ]);
  const standing = Object.values(state.players).filter(player => player.alive);
  const cells: GridPosition[] = [];
  for (let y = 0; y < state.map.height; y++) for (let x = 0; x < state.map.width; x++) {
    const cell = { x, y };
    if (state.map.tiles[y]![x] !== 'floor' || taken.has(cellKey(cell))) continue;
    if (standing.some(player => overlapsCell(player.position, state.config.player.hitboxSize, cell))) continue;
    cells.push(cell);
  }
  return cells;
}

function droppedKinds(player: Readonly<PlayerState>): PowerUpKind[] {
  const { bombUp, fireUp, speedUp } = player.bonuses;
  return [...Array<PowerUpKind>(bombUp).fill('bomb-up'), ...Array<PowerUpKind>(fireUp).fill('fire-up'), ...Array<PowerUpKind>(speedUp).fill('speed-up')];
}

/**
 * Everything that follows an elimination, whichever rule caused it: the bonuses won so far are scattered over
 * random free cells, the virus dies with its carrier and the player takes over a ship on the nearest border.
 * `aliveBefore` is who was alive when the tick began.
 */
export function processEliminations(state: GameState, events: GameEvent[], aliveBefore: ReadonlySet<string>): void {
  for (const id of Object.keys(state.players).sort()) {
    const player = state.players[id]!;
    if (!aliveBefore.has(id) || player.alive) continue;
    player.virus = false;
    player.immuneUntilTick = 0;
    const random = dropRandom(state, id);
    const cells = freeCells(state);
    for (const kind of droppedKinds(player)) {
      if (cells.length === 0) break;
      const pick = Math.floor(random() * cells.length);
      const cell = cells.splice(pick, 1)[0]!;
      state.powerUps[cellKey(cell)] = { cell, kind };
      events.push({ type: 'powerup:dropped', tick: state.tick, playerId: id, cell: { ...cell }, kind });
    }
    player.bonuses = { bombUp: 0, fireUp: 0, speedUp: 0 };
    const ring = nearestRing(player.position, state.map.width, state.map.height);
    player.ghost = { ring, hasBomb: true };
    player.position = ringPosition(ring, state.map.width, state.map.height);
  }
}
