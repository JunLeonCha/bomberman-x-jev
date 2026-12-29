import type { GridPosition, TileKind } from '@bomberman/game-core';

const DELTAS: readonly GridPosition[] = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];

/**
 * Presentation-only estimate of the cells a bomb will light, from public tiles.
 * The server stays the sole authority on explosions; this only draws the warning zone.
 * Each entry carries its distance from the bomb to stagger visual effects.
 */
export function blastPreview(tiles: readonly (readonly TileKind[])[], origin: GridPosition, range: number): { cell: GridPosition; distance: number }[] {
  const cells = [{ cell: origin, distance: 0 }];
  for (const delta of DELTAS) {
    for (let distance = 1; distance <= range; distance++) {
      const cell = { x: origin.x + delta.x * distance, y: origin.y + delta.y * distance };
      const tile = tiles[cell.y]?.[cell.x];
      if (!tile || tile === 'wall') break;
      cells.push({ cell, distance });
      if (tile === 'crate') break;
    }
  }
  return cells;
}
