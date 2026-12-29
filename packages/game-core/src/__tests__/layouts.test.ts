import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, MAP_LAYOUT_IDS, cellKey, createGame, generateMap, layoutWalls, validateConfig } from '../index.js';

const configFor = (mapLayout: (typeof MAP_LAYOUT_IDS)[number], crateDensity = 1) => ({ ...DEFAULT_CONFIG, mapLayout, crateDensity });

/** Crates are destructible, so only walls separate regions. */
function reachable(walls: boolean[][], from: { x: number; y: number }): Set<string> {
  const seen = new Set([cellKey(from)]);
  const queue = [from];
  while (queue.length) {
    const { x, y } = queue.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const next = { x: x + dx, y: y + dy };
      if (walls[next.y]?.[next.x] === false && !seen.has(cellKey(next))) { seen.add(cellKey(next)); queue.push(next); }
    }
  }
  return seen;
}

describe('Map layouts', () => {
  it('keeps every open cell connected to all four spawns, with a protected start', () => {
    for (const id of MAP_LAYOUT_IDS) {
      const walls = layoutWalls(id);
      const open = walls.flatMap((row, y) => row.flatMap((wall, x) => wall ? [] : [{ x, y }]));
      const spawns = [{ x: 1, y: 1 }, { x: 11, y: 1 }, { x: 1, y: 9 }, { x: 11, y: 9 }];
      const region = reachable(walls, spawns[0]!);
      expect(region.size, id).toBe(open.length);
      for (const spawn of spawns) {
        expect(walls[spawn.y]![spawn.x], `${id} spawn`).toBe(false);
      }
    }
  });

  it('never puts a wall or crate on a spawn or its two exits, for any seed', () => {
    for (const id of MAP_LAYOUT_IDS) for (const seed of [0, 1, 42, 999, 4_294_967_295]) {
      const { map } = generateMap(configFor(id), seed);
      for (const [x, y] of [[1, 1], [2, 1], [1, 2], [11, 1], [10, 1], [11, 2], [1, 9], [2, 9], [1, 8], [11, 9], [10, 9], [11, 8]] as const) {
        expect(map.tiles[y]![x], `${id}/${seed} (${x},${y})`).toBe('floor');
      }
    }
  });

  it('is deterministic, distinct per layout, and leaves classic unchanged', () => {
    const maps = MAP_LAYOUT_IDS.map(id => JSON.stringify(generateMap(configFor(id, 0.58), 77).map.tiles));
    expect(new Set(maps).size).toBe(MAP_LAYOUT_IDS.length);
    for (const id of MAP_LAYOUT_IDS) expect(generateMap(configFor(id), 5)).toEqual(generateMap(configFor(id), 5));
    expect(generateMap(DEFAULT_CONFIG, 123)).toEqual(generateMap({ ...DEFAULT_CONFIG, mapLayout: 'classic' }, 123));
  });

  it('collapses every open cell exactly once whatever the layout', () => {
    for (const id of MAP_LAYOUT_IDS) {
      const { map, collapsePath } = generateMap(configFor(id, 0.58), 31);
      const open = map.tiles.flat().filter(tile => tile !== 'wall').length;
      expect(new Set(collapsePath.map(cellKey)).size, id).toBe(collapsePath.length);
      expect(collapsePath.length, id).toBe(open);
    }
  });

  it('rejects an unknown layout and records the chosen one in the match config', () => {
    expect(() => validateConfig({ ...DEFAULT_CONFIG, mapLayout: 'maze' as never })).toThrow('layout');
    expect(createGame(configFor('islands', 0.5), 3, ['a', 'b']).config.mapLayout).toBe('islands');
  });
});
