import { cellKey, type GridPosition, type PublicGameSnapshot } from '@bomberman/game-core';
import { dangerous, DIRECTIONS, type DangerMap } from './danger';

export interface ReachableCell { cell: GridPosition; path: GridPosition[]; arrival: number }

/**
 * Walking distance from every open cell to the middle of the arena, the last place to collapse.
 * Straight-line distance would pin a bot against the wall nearest the middle instead of sending it
 * around through the door. Crates count as open since they can be blasted; only walls separate.
 */
export function distancesToCenter(snapshot: PublicGameSnapshot): Map<string, number> {
  const { width, height, tiles } = snapshot.map;
  const centerX = (width - 1) / 2, centerY = (height - 1) / 2;
  const open: GridPosition[] = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (tiles[y]![x] !== 'wall') open.push({ x, y });
  const manhattan = (cell: GridPosition): number => Math.abs(cell.x - centerX) + Math.abs(cell.y - centerY);
  // The exact middle may itself be a wall: start from the open cells closest to it.
  const closest = Math.min(...open.map(manhattan));
  const queue = open.filter(cell => manhattan(cell) === closest);
  const distances = new Map(queue.map(cell => [cellKey(cell), 0]));
  for (let index = 0; index < queue.length; index++) {
    const current = queue[index]!;
    const distance = distances.get(cellKey(current))!;
    for (const delta of DIRECTIONS) {
      const cell = { x: current.x + delta.x, y: current.y + delta.y };
      const tile = tiles[cell.y]?.[cell.x];
      if (!tile || tile === 'wall' || distances.has(cellKey(cell))) continue;
      distances.set(cellKey(cell), distance + 1);
      queue.push(cell);
    }
  }
  return distances;
}

/** Breadth-first search rejects hazards throughout both sides of every crossing. */
export function reachableCells(
  snapshot: PublicGameSnapshot,
  start: GridPosition,
  speed: number,
  danger: DangerMap,
  horizon = 72,
): ReachableCell[] {
  const travel = Math.ceil(1000 / speed) + 1;
  const blocked = new Set(snapshot.bombs.map(bomb => cellKey(bomb.cell)));
  const queue: ReachableCell[] = [{ cell: start, path: [start], arrival: snapshot.tick }];
  const seen = new Set([cellKey(start)]);
  const result: ReachableCell[] = [];
  for (let index = 0; index < queue.length; index++) {
    const current = queue[index]!;
    result.push(current);
    if (current.arrival + travel > snapshot.tick + horizon) continue;
    for (const delta of DIRECTIONS) {
      const cell = { x: current.cell.x + delta.x, y: current.cell.y + delta.y };
      const key = cellKey(cell);
      if (seen.has(key) || snapshot.map.tiles[cell.y]?.[cell.x] !== 'floor' || blocked.has(key)) continue;
      const arrival = current.arrival + travel;
      // The player's hitbox straddles each pair of cells during the crossing.
      if (dangerous(danger, current.cell, current.arrival, arrival)
        || dangerous(danger, cell, current.arrival, arrival + 3)) continue;
      seen.add(key);
      queue.push({ cell, arrival, path: [...current.path, cell] });
    }
  }
  return result;
}
