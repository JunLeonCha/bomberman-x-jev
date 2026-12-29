import { overlapsCell } from '../map/coordinates.js';
import { TILE_UNITS, type BombState, type Direction, type GameMap, type GridPosition, type PlayerState, type WorldPosition } from '../types/index.js';

function solidCells(map: Readonly<GameMap>, bombs: Readonly<Record<string, BombState>>, playerId: string, position: WorldPosition, hitboxSize: number): GridPosition[] {
  const result: GridPosition[] = [];
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
    if (map.tiles[y]![x] !== 'floor') result.push({ x, y });
  }
  for (const bomb of Object.values(bombs)) {
    if (bomb.ownerId === playerId && bomb.ownerCanExit && overlapsCell(position, hitboxSize, bomb.cell)) continue;
    result.push(bomb.cell);
  }
  return result;
}

export function canOccupy(position: WorldPosition, hitboxSize: number, map: Readonly<GameMap>, bombs: Readonly<Record<string, BombState>>, playerId: string): boolean {
  const half = hitboxSize / 2;
  if (position.x - half < 0 || position.y - half < 0 || position.x + half > map.width * TILE_UNITS || position.y + half > map.height * TILE_UNITS) return false;
  return !solidCells(map, bombs, playerId, position, hitboxSize).some(cell => overlapsCell(position, hitboxSize, cell));
}

/** Analytical swept AABB on one axis: checks the entire trajectory even above one tile/tick. */
export function move(player: Readonly<PlayerState>, direction: Direction | null, map: Readonly<GameMap>, bombs: Readonly<Record<string, BombState>>, hitboxSize = 640): WorldPosition {
  const start = player.position;
  if (!player.alive || direction === null) return { ...start };
  const half = hitboxSize / 2;
  const axis = direction === 'left' || direction === 'right' ? 'x' : 'y';
  const other = axis === 'x' ? 'y' : 'x';
  const sign = direction === 'left' || direction === 'up' ? -1 : 1;
  let target = start[axis] + sign * player.stats.speed;
  target = Math.max(half, Math.min((axis === 'x' ? map.width : map.height) * TILE_UNITS - half, target));
  for (const cell of solidCells(map, bombs, player.id, start, hitboxSize)) {
    if (start[other] + half <= cell[other] * TILE_UNITS || start[other] - half >= (cell[other] + 1) * TILE_UNITS) continue;
    const near = cell[axis] * TILE_UNITS, far = near + TILE_UNITS;
    if (sign > 0 && start[axis] + half <= near) target = Math.min(target, near - half);
    if (sign < 0 && start[axis] - half >= far) target = Math.max(target, far + half);
  }
  return { ...start, [axis]: target };
}

/**
 * How far from the middle of a free lane a player may be and still get slid onto it.
 * Past the hitbox half-width (320) so a player who is not quite high enough still turns the corner.
 */
export const SLIDE_REACH = 700;

export interface MoveResult { position: WorldPosition; /** The direction that actually moved the player (or the requested one if blocked). */ direction: Direction | null }

const opposite = (a: Direction, b: Direction): boolean => (a === 'up' && b === 'down') || (a === 'down' && b === 'up') || (a === 'left' && b === 'right') || (a === 'right' && b === 'left');

/**
 * Corner assist. When `direction` is fully blocked by the corner of a block, nudge the player along the other axis
 * toward the nearest lane that is actually free ahead, so a turn that is a few units off still succeeds.
 * Returns null when no lane is close enough or free, so real walls still stop the player.
 */
function slideAroundCorner(player: Readonly<PlayerState>, direction: Direction, map: Readonly<GameMap>, bombs: Readonly<Record<string, BombState>>, hitboxSize: number): WorldPosition | null {
  const start = player.position;
  const axis = direction === 'left' || direction === 'right' ? 'x' : 'y';
  const other = axis === 'x' ? 'y' : 'x';
  const sign = direction === 'left' || direction === 'up' ? -1 : 1;
  const lane = Math.floor(start[other] / TILE_UNITS);
  const candidates = [lane - 1, lane, lane + 1]
    .map(index => ({ center: index * TILE_UNITS + TILE_UNITS / 2 }))
    .map(candidate => ({ ...candidate, distance: Math.abs(candidate.center - start[other]) }))
    .filter(candidate => candidate.distance > 0 && candidate.distance <= SLIDE_REACH)
    .sort((left, right) => left.distance - right.distance || left.center - right.center);
  for (const { center, distance } of candidates) {
    const standing = { ...start, [other]: center };
    const ahead = { ...start, [other]: center, [axis]: start[axis] + sign * player.stats.speed };
    if (!canOccupy(standing, hitboxSize, map, bombs, player.id) || !canOccupy(ahead, hitboxSize, map, bombs, player.id)) continue;
    const nudge = Math.min(player.stats.speed, distance) * (center > start[other] ? 1 : -1);
    const next = { ...start, [other]: start[other] + nudge };
    if (canOccupy(next, hitboxSize, map, bombs, player.id)) return next;
  }
  return null;
}

function tryDirection(player: Readonly<PlayerState>, direction: Direction, map: Readonly<GameMap>, bombs: Readonly<Record<string, BombState>>, hitboxSize: number): WorldPosition | null {
  const straight = move(player, direction, map, bombs, hitboxSize);
  if (straight.x !== player.position.x || straight.y !== player.position.y) return straight;
  return slideAroundCorner(player, direction, map, bombs, hitboxSize);
}

/**
 * Movement as the match applies it: the requested direction first (sliding around corners if needed),
 * then the secondary direction the player is also holding if the first goes nowhere.
 * That second key is what turns a diagonal press into a smooth slide along a wall.
 */
export function moveWithAssist(player: Readonly<PlayerState>, primary: Direction | null, secondary: Direction | null, map: Readonly<GameMap>, bombs: Readonly<Record<string, BombState>>, hitboxSize = 640): MoveResult {
  if (!player.alive) return { position: { ...player.position }, direction: null };
  if (primary) {
    const moved = tryDirection(player, primary, map, bombs, hitboxSize);
    if (moved) return { position: moved, direction: primary };
  }
  if (secondary && secondary !== primary && !(primary && opposite(primary, secondary))) {
    const moved = tryDirection(player, secondary, map, bombs, hitboxSize);
    if (moved) return { position: moved, direction: secondary };
  }
  return { position: { ...player.position }, direction: primary };
}
