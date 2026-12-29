import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, TILE_UNITS, cellCenter, cellKey, createGame, generateMap, mulberry32, validateConfig, worldToCell } from '../index.js';

describe('seeded map and domain configuration', () => {
  it('repeats map, hidden rewards and collapse path for the same seed', () => {
    for (const seed of [0, 1, 42, 2_147_483_647, 4_294_967_295]) expect(generateMap(DEFAULT_CONFIG, seed)).toEqual(generateMap(DEFAULT_CONFIG, seed));
    expect(generateMap(DEFAULT_CONFIG, 1)).not.toEqual(generateMap(DEFAULT_CONFIG, 2));
  });
  it('uses a stable Mulberry32 sequence', () => {
    const random = mulberry32(1);
    expect([random(), random(), random()]).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
  });
  it('makes exactly 13 × 11 tiles, permanent borders and even/even pillars', () => {
    const { map } = generateMap(DEFAULT_CONFIG, 123);
    expect([map.width, map.height, map.tiles.length]).toEqual([13, 11, 11]);
    for (let y = 0; y < 11; y++) {
      expect(map.tiles[y]).toHaveLength(13);
      for (let x = 0; x < 13; x++) {
        expect(['floor', 'wall', 'crate']).toContain(map.tiles[y]![x]);
        const permanent = x === 0 || y === 0 || x === 12 || y === 10 || (x % 2 === 0 && y % 2 === 0);
        expect(map.tiles[y]![x] === 'wall').toBe(permanent);
      }
    }
  });
  it('protects every spawn and both immediate exits even at maximum crate density', () => {
    for (let seed = 0; seed < 20; seed++) {
      const { map, spawns } = generateMap({ ...DEFAULT_CONFIG, crateDensity: 1 }, seed);
      expect(spawns).toEqual([{ x: 1, y: 1 }, { x: 11, y: 1 }, { x: 1, y: 9 }, { x: 11, y: 9 }]);
      for (const { x, y } of spawns) {
        expect(map.tiles[y]![x]).toBe('floor');
        expect(map.tiles[y]![x === 1 ? 2 : 10]).toBe('floor');
        expect(map.tiles[y === 1 ? 2 : 8]![x]).toBe('floor');
      }
    }
  });
  it('preassigns rewards only inside crates and honors configurable weights', () => {
    const config = { ...DEFAULT_CONFIG, crateDensity: 1, powerUp: { dropChance: 1, weights: { bombUp: 0, fireUp: 0, speedUp: 1 } } };
    const { map, hiddenPowerUps } = generateMap(config, 15);
    expect(Object.keys(hiddenPowerUps).length).toBeGreaterThan(0);
    for (const [key, kind] of Object.entries(hiddenPowerUps)) {
      const [x, y] = key.split(':').map(Number);
      expect(map.tiles[y!]![x!]).toBe('crate');
      expect(kind).toBe('speed-up');
    }
    expect(Object.keys(generateMap({ ...DEFAULT_CONFIG, crateDensity: 0 }, 15).hiddenPowerUps)).toHaveLength(0);
  });
  it('visits every nonpermanent interior cell exactly once in its collapse path', () => {
    for (let seed = 0; seed < 12; seed++) {
      const { map, collapsePath } = generateMap(DEFAULT_CONFIG, seed);
      const cells = collapsePath.map(cellKey);
      expect(new Set(cells).size).toBe(cells.length);
      const eligible = map.tiles.flatMap((row, y) => row.flatMap((tile, x) => tile === 'wall' ? [] : [cellKey({ x, y })]));
      expect([...cells].sort()).toEqual(eligible.sort());
      expect([1, 11]).toContain(collapsePath[0]!.x);
      expect([1, 9]).toContain(collapsePath[0]!.y);
    }
  });
  it('converts exact integer cell centers without tying world positions to pixels', () => {
    expect(TILE_UNITS).toBe(1000);
    expect(cellCenter({ x: 1, y: 1 })).toEqual({ x: 1500, y: 1500 });
    for (let y = 0; y < 11; y++) for (let x = 0; x < 13; x++) expect(worldToCell(cellCenter({ x, y }))).toEqual({ x, y });
    expect(worldToCell({ x: 1999, y: 2000 })).toEqual({ x: 1, y: 2 });
  });
  it('owns and deeply freezes match configuration', () => {
    const input = structuredClone(DEFAULT_CONFIG);
    const state = createGame(input, 42, ['p1', 'p2']);
    input.player.initialSpeed = 100;
    expect(state.config.player.initialSpeed).toBe(90);
    expect(Object.isFrozen(state.config)).toBe(true);
    expect(Object.isFrozen(state.config.powerUp.weights)).toBe(true);
  });
  it('does not encode the secret seed in its default public match identifier', () => {
    expect(createGame(DEFAULT_CONFIG, 987654321, ['p1', 'p2']).matchId).toBe('headless-match');
  });
  it.each([
    { ...DEFAULT_CONFIG, mapWidth: 12 },
    { ...DEFAULT_CONFIG, tickRate: 0 },
    { ...DEFAULT_CONFIG, crateDensity: NaN },
    { ...DEFAULT_CONFIG, player: { ...DEFAULT_CONFIG.player, hitboxSize: 641 } },
    { ...DEFAULT_CONFIG, player: { ...DEFAULT_CONFIG.player, initialSpeed: 121 } },
    { ...DEFAULT_CONFIG, bomb: { ...DEFAULT_CONFIG.bomb, fuseTicks: 1.5 } },
    { ...DEFAULT_CONFIG, powerUp: { dropChance: 1.1, weights: DEFAULT_CONFIG.powerUp.weights } },
    { ...DEFAULT_CONFIG, powerUp: { dropChance: 0.2, weights: { bombUp: 0, fireUp: 0, speedUp: 0 } } },
    { ...DEFAULT_CONFIG, suddenDeath: { startTick: 100, endTick: 50, warningTicks: 15 } },
  ])('rejects invalid configuration %#', config => expect(() => validateConfig(config)).toThrow());
  it('rejects duplicate, unsafe and out-of-range participants or seeds', () => {
    for (const players of [['p1'], ['p1', 'p1'], ['p1', '__proto__'], ['a', 'b', 'c', 'd', 'e']]) expect(() => createGame(DEFAULT_CONFIG, 1, players)).toThrow();
    expect(() => generateMap(DEFAULT_CONFIG, NaN)).toThrow();
    expect(() => generateMap(DEFAULT_CONFIG, 1.5)).toThrow();
  });
});
