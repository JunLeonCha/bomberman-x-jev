import { validateConfig } from '../config/game-config.js';
import { cellKey } from './coordinates.js';
import { MAP_LAYOUTS } from './layouts.js';
import type { GameConfig, GeneratedMap, GridPosition, PowerUpKind, TileKind } from '../types/index.js';

/** Mulberry32: the sole random source; stable row-major generation order is part of V1. */
export function mulberry32(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6D2B79F5) | 0;
    let result = Math.imul(value ^ (value >>> 15), 1 | value);
    result ^= result + Math.imul(result ^ (result >>> 7), 61 | result);
    return ((result ^ (result >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function generateMap(input: GameConfig, seed: number): GeneratedMap {
  const config = validateConfig(input);
  if (!Number.isSafeInteger(seed)) throw new Error('Seed must be a safe integer');
  const random = mulberry32(seed);
  const layout = MAP_LAYOUTS[config.mapLayout!];
  const crateDensity = Math.min(1, config.crateDensity! * layout.crateFactor);
  const width = config.mapWidth, height = config.mapHeight;
  const spawns = [{ x: 1, y: 1 }, { x: width - 2, y: 1 }, { x: 1, y: height - 2 }, { x: width - 2, y: height - 2 }];
  const safe = new Set<string>();
  for (const cell of spawns) {
    safe.add(cellKey(cell));
    safe.add(cellKey({ x: cell.x === 1 ? 2 : width - 3, y: cell.y }));
    safe.add(cellKey({ x: cell.x, y: cell.y === 1 ? 2 : height - 3 }));
  }
  const hiddenPowerUps: Record<string, PowerUpKind> = {};
  const { bombUp, fireUp, speedUp } = config.powerUp.weights;
  const virus = config.powerUp.weights.virus ?? 0;
  const totalWeight = bombUp + fireUp + speedUp + virus;
  const tiles: TileKind[][] = [];
  for (let y = 0; y < height; y++) {
    const row: TileKind[] = [];
    for (let x = 0; x < width; x++) {
      const key = cellKey({ x, y });
      let tile: TileKind = 'floor';
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1 || layout.wall(x, y)) tile = 'wall';
      else if (!safe.has(key) && random() < crateDensity) {
        tile = 'crate';
        if (random() < config.powerUp.dropChance) {
          const roll = random() * totalWeight;
          hiddenPowerUps[key] = roll < bombUp ? 'bomb-up' : roll < bombUp + fireUp ? 'fire-up' : roll < bombUp + fireUp + speedUp ? 'speed-up' : 'virus';
        }
      }
      row.push(tile);
    }
    tiles.push(row);
  }
  // Reflect a clockwise inward spiral by seeded axes. All variants still begin at a corner.
  const flipX = random() < 0.5, flipY = random() < 0.5;
  const path: GridPosition[] = [];
  let left = 1, right = width - 2, top = 1, bottom = height - 2;
  const append = (x: number, y: number) => {
    const cell = { x: flipX ? width - 1 - x : x, y: flipY ? height - 1 - y : y };
    if (tiles[cell.y]![cell.x] !== 'wall') path.push(cell);
  };
  while (left <= right && top <= bottom) {
    for (let x = left; x <= right; x++) append(x, top);
    top++;
    for (let y = top; y <= bottom; y++) append(right, y);
    right--;
    if (top <= bottom) { for (let x = right; x >= left; x--) append(x, bottom); bottom--; }
    if (left <= right) { for (let y = bottom; y >= top; y--) append(left, y); left++; }
  }
  return { map: { width, height, tiles }, spawns, hiddenPowerUps, collapsePath: path };
}
