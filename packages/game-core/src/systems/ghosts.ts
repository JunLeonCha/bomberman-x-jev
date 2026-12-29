import { cellKey, worldToCell } from '../map/coordinates.js';
import { TILE_UNITS, type Direction, type GameEvent, type GameState, type GridPosition, type PlayerCommands, type PlayerState, type WorldPosition } from '../types/index.js';

/**
 * The ship of an eliminated player travels along the border of the arena. The path is the middle line of the
 * border cells, walked clockwise from the top-left corner, so a single number (`ring`) describes where it is.
 * Edge 0 is the top (heading right), 1 the right side (down), 2 the bottom (left), 3 the left side (up).
 */
const FORWARD: readonly Direction[] = ['right', 'down', 'left', 'up'];
const OPPOSITE: Readonly<Record<Direction, Direction>> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];

const mod = (value: number, size: number): number => ((value % size) + size) % size;

/** Ring distances at which the four edges start; each start is also a corner of the arena. */
function cornerStarts(width: number, height: number): number[] {
  const top = (width - 1) * TILE_UNITS, side = (height - 1) * TILE_UNITS;
  return [0, top, top + side, 2 * top + side];
}

export function ringLength(width: number, height: number): number {
  return 2 * ((width - 1) + (height - 1)) * TILE_UNITS;
}

export function ringPosition(ring: number, width: number, height: number): WorldPosition {
  const top = (width - 1) * TILE_UNITS, side = (height - 1) * TILE_UNITS, half = TILE_UNITS / 2;
  let p = mod(ring, ringLength(width, height));
  if (p < top) return { x: half + p, y: half };
  p -= top;
  if (p < side) return { x: top + half, y: half + p };
  p -= side;
  if (p < top) return { x: top + half - p, y: side + half };
  p -= top;
  return { x: half, y: side + half - p };
}

/** Where the border meets a world position the most closely: the point where a dead player's ship appears. */
export function nearestRing(position: WorldPosition, width: number, height: number): number {
  const top = (width - 1) * TILE_UNITS, side = (height - 1) * TILE_UNITS, half = TILE_UNITS / 2;
  const alongX = Math.max(0, Math.min(top, position.x - half));
  const alongY = Math.max(0, Math.min(side, position.y - half));
  const candidates = [
    { distance: Math.abs(position.y - half), ring: alongX },
    { distance: Math.abs(position.x - (top + half)), ring: top + alongY },
    { distance: Math.abs(position.y - (side + half)), ring: top + side + (top - alongX) },
    { distance: Math.abs(position.x - half), ring: 2 * top + side + (side - alongY) },
  ];
  return candidates.reduce((best, candidate) => candidate.distance < best.distance ? candidate : best).ring;
}

/**
 * The key that moves a ship one way (`+1` clockwise, `-1` counter-clockwise) along the border.
 * On a corner both edges are available, which is how a held key turns it.
 */
export function ringMoveDirection(ring: number, sign: 1 | -1, width: number, height: number): Direction {
  const starts = cornerStarts(width, height);
  const p = mod(ring, ringLength(width, height));
  const corner = starts.indexOf(p);
  if (corner >= 0) return sign > 0 ? FORWARD[corner]! : OPPOSITE[FORWARD[(corner + 3) % 4]!];
  const edge = starts.filter(start => start < p).length - 1;
  return sign > 0 ? FORWARD[edge]! : OPPOSITE[FORWARD[edge]!];
}

/** Which way along the ring a pressed key leads, or 0 when it leads nowhere from here. */
export function ringDelta(ring: number, direction: Direction | null, width: number, height: number): -1 | 0 | 1 {
  if (!direction) return 0;
  if (ringMoveDirection(ring, 1, width, height) === direction) return 1;
  if (ringMoveDirection(ring, -1, width, height) === direction) return -1;
  return 0;
}

/** Moves along the ring without ever running past a corner: the ship stops there and waits for the turn. */
export function moveRing(ring: number, sign: -1 | 0 | 1, speed: number, width: number, height: number): number {
  const length = ringLength(width, height);
  const p = mod(ring, length);
  if (sign === 0) return p;
  const starts = cornerStarts(width, height);
  if (sign > 0) {
    const next = p + speed;
    const corner = [...starts.slice(1), length].find(start => p < start && start <= next);
    return mod(corner ?? next, length);
  }
  if (p === 0) return mod(length - speed, length);
  const next = p - speed;
  const corner = [...starts].reverse().find(start => next <= start && start < p);
  return mod(corner ?? next, length);
}

/** Cell a bomb thrown from this border cell lands on, or null in a corner (no inward direction) or off the border. */
export function throwTarget(cell: GridPosition, width: number, height: number, distance: number): GridPosition | null {
  const lastX = width - 1, lastY = height - 1;
  if ((cell.x === 0 || cell.x === lastX) && (cell.y === 0 || cell.y === lastY)) return null;
  if (cell.y === 0) return { x: cell.x, y: distance };
  if (cell.y === lastY) return { x: cell.x, y: lastY - distance };
  if (cell.x === 0) return { x: distance, y: cell.y };
  if (cell.x === lastX) return { x: lastX - distance, y: cell.y };
  return null;
}

/** Ring distance of the middle of a border cell, for steering a ship toward it. */
export function ringOfCell(cell: GridPosition, width: number, height: number): number | null {
  const lastX = width - 1, lastY = height - 1;
  const top = lastX * TILE_UNITS, side = lastY * TILE_UNITS;
  if (cell.y === 0 && cell.x >= 0 && cell.x <= lastX) return cell.x * TILE_UNITS;
  if (cell.x === lastX && cell.y >= 0 && cell.y <= lastY) return top + cell.y * TILE_UNITS;
  if (cell.y === lastY && cell.x >= 0 && cell.x <= lastX) return top + side + (lastX - cell.x) * TILE_UNITS;
  if (cell.x === 0 && cell.y >= 0 && cell.y <= lastY) return 2 * top + side + (lastY - cell.y) * TILE_UNITS;
  return null;
}

/**
 * Where a bomb thrown at `aimed` really comes down. If that cell is not free (a wall, a crate, a bomb) the bomb
 * bounces back toward the ship, one cell at a time, onto the first free cell. Null when nothing on the way is free.
 * `from` is the border cell the ship throws from; it is never a landing place.
 */
export function lobLanding(tiles: ReadonlyArray<ReadonlyArray<string>>, blocked: ReadonlySet<string>, from: GridPosition, aimed: GridPosition): GridPosition | null {
  const dx = Math.sign(from.x - aimed.x), dy = Math.sign(from.y - aimed.y);
  for (let cell = { ...aimed }; cell.x !== from.x || cell.y !== from.y; cell = { x: cell.x + dx, y: cell.y + dy }) {
    if (tiles[cell.y]?.[cell.x] === 'floor' && !blocked.has(cellKey(cell))) return cell;
  }
  return null;
}

/** What the ship would throw from where it stands: the cell it aims at and the cell the bomb lands on, or null. */
export function plannedThrow(state: Readonly<GameState>, player: Readonly<PlayerState>): { from: GridPosition; aimed: GridPosition; target: GridPosition } | null {
  const { width, height } = state.map;
  const from = worldToCell(player.position);
  const aimed = throwTarget(from, width, height, state.config.ghost.throwDistance);
  if (!aimed) return null;
  const blocked = new Set([...Object.values(state.bombs).map(bomb => cellKey(bomb.cell)), ...Object.values(state.lobs).map(lob => cellKey(lob.target))]);
  const target = lobLanding(state.map.tiles, blocked, from, aimed);
  return target ? { from, aimed, target } : null;
}

/** Ships move first, then throw, so a throw always uses the position the player sees. */
export function advanceGhosts(state: GameState, commands: PlayerCommands, events: GameEvent[]): void {
  const { width, height } = state.map;
  const valid = (value: unknown): Direction | null => typeof value === 'string' && DIRECTIONS.includes(value as Direction) ? value as Direction : null;
  for (const id of Object.keys(state.players).sort()) {
    const player = state.players[id]!;
    const ghost = player.ghost;
    if (player.alive || !ghost) continue;
    const command = commands[id];
    const primary = valid(command?.direction), secondary = valid(command?.secondary);
    const sign = ringDelta(ghost.ring, primary, width, height) || (secondary && secondary !== primary ? ringDelta(ghost.ring, secondary, width, height) : 0);
    if (sign !== 0) {
      player.facing = ringMoveDirection(ghost.ring, sign, width, height);
      ghost.ring = moveRing(ghost.ring, sign, state.config.ghost.speed, width, height);
    }
    player.position = ringPosition(ghost.ring, width, height);
    if (command?.placeBomb !== true || !ghost.hasBomb) continue;
    const plan = plannedThrow(state, player);
    if (!plan) continue;
    const bombId = `${state.matchId}:${state.tick}:${id}:ghost`;
    const landAtTick = state.tick + state.config.ghost.flightTicks;
    state.lobs[bombId] = {
      id: bombId, ownerId: id, from: plan.from, aimed: plan.aimed, target: plan.target, launchedAtTick: state.tick,
      landAtTick, explodeAtTick: landAtTick + state.config.bomb.fuseTicks, blastRange: state.config.ghost.blastRange,
    };
    ghost.hasBomb = false;
    events.push({ type: 'ghost:thrown', tick: state.tick, bombId, playerId: id, from: plan.from, aimed: plan.aimed, target: plan.target });
  }
}

/**
 * A bomb in the air becomes a normal bomb when it lands. If its cell stopped being free during the flight it bounces
 * back toward the ship like at the throw; it is only lost when nothing on the way is free.
 */
export function landLobbedBombs(state: GameState, events: GameEvent[]): void {
  for (const id of Object.keys(state.lobs).sort()) {
    const lob = state.lobs[id]!;
    if (lob.landAtTick > state.tick) continue;
    delete state.lobs[id];
    const landing = lobLanding(state.map.tiles, new Set(Object.values(state.bombs).map(bomb => cellKey(bomb.cell))), lob.from, lob.target);
    if (!landing) continue;
    state.bombs[id] = {
      id, ownerId: lob.ownerId, cell: landing, placedAtTick: lob.landAtTick,
      explodeAtTick: lob.explodeAtTick, blastRange: lob.blastRange, ownerCanExit: false,
    };
    events.push({ type: 'bomb:placed', tick: state.tick, bombId: id, playerId: lob.ownerId });
  }
}

/** The ship has its bomb back as soon as the previous one is gone: exploded, destroyed, or lost on landing. */
export function rechargeGhosts(state: GameState): void {
  for (const id of Object.keys(state.players)) {
    const ghost = state.players[id]!.ghost;
    if (!ghost || ghost.hasBomb) continue;
    const pending = Object.values(state.lobs).some(lob => lob.ownerId === id)
      || Object.values(state.bombs).some(bomb => bomb.ownerId === id && bomb.id.endsWith(':ghost'));
    if (!pending) ghost.hasBomb = true;
  }
}
