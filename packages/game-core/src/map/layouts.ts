/** Fixed-wall patterns for the 13 × 11 arena. Border walls are always added by the generator. */
export const MAP_LAYOUT_IDS = ['classic', 'open', 'chambers', 'serpent', 'islands'] as const;
export type MapLayoutId = typeof MAP_LAYOUT_IDS[number];
export const DEFAULT_MAP_LAYOUT: MapLayoutId = 'classic';

export interface MapLayout {
  id: MapLayoutId;
  /** Scales `crateDensity`; sparser layouts keep the arena playable. */
  crateFactor: number;
  /** Interior cells (borders excluded) that are indestructible walls. */
  wall: (x: number, y: number) => boolean;
}

const inSet = (cells: readonly (readonly [number, number])[]) => {
  const keys = new Set(cells.map(([x, y]) => `${x}:${y}`));
  return (x: number, y: number): boolean => keys.has(`${x}:${y}`);
};
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const islandWalls = inSet([
  ...range(3, 4).flatMap(x => [[x, 3], [x, 7]] as const),
  ...range(8, 9).flatMap(x => [[x, 3], [x, 7]] as const),
  ...range(5, 7).map(x => [x, 5] as const), [6, 2], [6, 8], [2, 5], [10, 5],
]);

export const MAP_LAYOUTS: Readonly<Record<MapLayoutId, MapLayout>> = {
  classic: { id: 'classic', crateFactor: 1, wall: (x, y) => x % 2 === 0 && y % 2 === 0 },
  open: { id: 'open', crateFactor: 0.8, wall: (x, y) => x % 4 === 2 && y % 4 === 2 },
  // A cross of walls with one door per arm leaves four chambers linked in a ring.
  chambers: {
    id: 'chambers', crateFactor: 0.9,
    wall: (x, y) => (x === 6 && ![3, 7].includes(y)) || (y === 5 && ![3, 9].includes(x)),
  },
  // Two long walls force a snake-like route between the three bands.
  serpent: {
    id: 'serpent', crateFactor: 0.85,
    wall: (x, y) => (y === 3 && x <= 9) || (y === 7 && x >= 3) || (x % 2 === 0 && y % 2 === 0 && y !== 3 && y !== 7),
  },
  islands: { id: 'islands', crateFactor: 0.85, wall: islandWalls },
};

export function isMapLayoutId(value: unknown): value is MapLayoutId {
  return typeof value === 'string' && (MAP_LAYOUT_IDS as readonly string[]).includes(value);
}

/** Pure wall grid, border included, for previews and tests. */
export function layoutWalls(id: MapLayoutId, width = 13, height = 11): boolean[][] {
  const layout = MAP_LAYOUTS[id];
  return Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) =>
    x === 0 || y === 0 || x === width - 1 || y === height - 1 || layout.wall(x, y)));
}
