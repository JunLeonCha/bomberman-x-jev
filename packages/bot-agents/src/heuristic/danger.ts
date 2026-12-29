import { cellKey, type GridPosition, type PublicBombState, type PublicGameSnapshot } from '@bomberman/game-core';

export interface DangerInterval { from: number; until: number }
export type DangerMap = Map<string, DangerInterval[]>;
export const DIRECTIONS = [
  { direction: 'up', x: 0, y: -1 },
  { direction: 'right', x: 1, y: 0 },
  { direction: 'down', x: 0, y: 1 },
  { direction: 'left', x: -1, y: 0 },
] as const;

/** Uses visible obstacles only, including the crate that stops each ray. */
export function blastCells(snapshot: PublicGameSnapshot, cell: GridPosition, range: number): GridPosition[] {
  const result = [cell];
  for (const delta of DIRECTIONS) {
    for (let distance = 1; distance <= range; distance++) {
      const next = { x: cell.x + delta.x * distance, y: cell.y + delta.y * distance };
      const tile = snapshot.map.tiles[next.y]?.[next.x];
      if (!tile || tile === 'wall') break;
      result.push(next);
      if (tile === 'crate') break;
    }
  }
  return result;
}

/** Bomb deadlines are relaxed until chain reactions reach a fixed point. */
export function buildDangerMap(snapshot: PublicGameSnapshot, extraBombs: PublicBombState[] = [], flameTicks = 15): DangerMap {
  const danger: DangerMap = new Map();
  const add = (cell: GridPosition, from: number, until: number) => {
    const key = cellKey(cell);
    const intervals = danger.get(key) ?? [];
    intervals.push({ from, until });
    danger.set(key, intervals);
  };
  // A bomb in the air is as good as landed: its target cell and deadline are public from the moment it is thrown.
  const lobbed: PublicBombState[] = (snapshot.lobs ?? []).map(lob => ({
    id: lob.id, ownerId: lob.ownerId, cell: lob.target, placedAtTick: lob.landAtTick, explodeAtTick: lob.explodeAtTick, blastRange: lob.blastRange,
  }));
  const bombs = [...snapshot.bombs, ...lobbed, ...extraBombs];
  const deadlines = bombs.map(bomb => bomb.explodeAtTick);
  const rays = bombs.map(bomb => new Set(blastCells(snapshot, bomb.cell, bomb.blastRange).map(cellKey)));
  for (let pass = 0; pass < bombs.length; pass++) {
    let changed = false;
    for (let source = 0; source < bombs.length; source++) {
      for (let target = 0; target < bombs.length; target++) {
        if (rays[source]!.has(cellKey(bombs[target]!.cell)) && deadlines[source]! < deadlines[target]!) {
          deadlines[target] = deadlines[source]!;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  bombs.forEach((_bomb, index) => {
    for (const key of rays[index]!) {
      const [x, y] = key.split(':').map(Number);
      add({ x: x!, y: y! }, deadlines[index]!, deadlines[index]! + flameTicks);
    }
  });
  for (const flame of snapshot.flames) add(flame.cell, snapshot.tick, flame.expiresAtTick);
  for (const cell of snapshot.suddenDeath.warnedCells) add(cell, snapshot.tick, Number.POSITIVE_INFINITY);
  // Nobody wants the virus: a skull is a cell to walk around, like a flame.
  for (const powerUp of snapshot.powerUps) if (powerUp.kind === 'virus') add(powerUp.cell, snapshot.tick, Number.POSITIVE_INFINITY);
  return danger;
}

/** Adds a hazard to an existing map, for dangers that depend on who is asking (such as a carrier of the virus). */
export function markDanger(danger: DangerMap, cell: GridPosition, from: number, until: number): void {
  const key = cellKey(cell);
  danger.set(key, [...(danger.get(key) ?? []), { from, until }]);
}

export function dangerous(danger: DangerMap, cell: GridPosition, from: number, until = from + 1): boolean {
  return (danger.get(cellKey(cell)) ?? []).some(interval => interval.from < until && interval.until > from);
}

/** Tick at which a cell next becomes unsafe, or +Infinity if it never does. */
export function firstDanger(danger: DangerMap, cell: GridPosition, from: number): number {
  let first = Number.POSITIVE_INFINITY;
  for (const interval of danger.get(cellKey(cell)) ?? []) {
    if (interval.until > from) first = Math.min(first, Math.max(from, interval.from));
  }
  return first;
}
