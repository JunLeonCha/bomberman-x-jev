import { TILE_UNITS, type GridPosition, type WorldPosition } from '../types/index.js';

export function cellKey(cell: GridPosition): string { return `${cell.x}:${cell.y}`; }
export function cellCenter(cell: GridPosition): WorldPosition {
  return { x: cell.x * TILE_UNITS + TILE_UNITS / 2, y: cell.y * TILE_UNITS + TILE_UNITS / 2 };
}
export function worldToCell(position: WorldPosition): GridPosition {
  return { x: Math.floor(position.x / TILE_UNITS), y: Math.floor(position.y / TILE_UNITS) };
}
/** Touching edges do not overlap. All collision and damage share this convention. */
export function overlapsCell(position: WorldPosition, hitboxSize: number, cell: GridPosition): boolean {
  const half = hitboxSize / 2;
  return position.x + half > cell.x * TILE_UNITS && position.x - half < (cell.x + 1) * TILE_UNITS &&
    position.y + half > cell.y * TILE_UNITS && position.y - half < (cell.y + 1) * TILE_UNITS;
}

/** Swept damage for a one-axis move; crossing an existing flame is lethal. */
export function sweptOverlapsCell(start: WorldPosition, end: WorldPosition, hitboxSize: number, cell: GridPosition): boolean {
  const half = hitboxSize / 2;
  return Math.max(start.x, end.x) + half > cell.x * TILE_UNITS && Math.min(start.x, end.x) - half < (cell.x + 1) * TILE_UNITS &&
    Math.max(start.y, end.y) + half > cell.y * TILE_UNITS && Math.min(start.y, end.y) - half < (cell.y + 1) * TILE_UNITS;
}
