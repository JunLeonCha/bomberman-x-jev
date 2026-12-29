import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, canOccupy, createGame, step, type Direction, type PlayerCommands } from '../index.js';

describe('deterministic pure aggregate transitions', () => {
  it('replays the same command log to the exact same states and events', () => {
    const directions: Direction[] = ['right', 'down', 'left', 'up'];
    const log: PlayerCommands[] = Array.from({ length: 350 }, (_, tick) => ({
      p1: { direction: directions[Math.floor(tick / 12) % 4]!, placeBomb: tick % 37 === 0 },
      p2: { direction: directions[Math.floor(tick / 13 + 2) % 4]!, placeBomb: tick % 43 === 0 },
    }));
    let first = createGame(DEFAULT_CONFIG, 391, ['p1', 'p2'], 'replay');
    let replay = createGame(DEFAULT_CONFIG, 391, ['p1', 'p2'], 'replay');
    for (const commands of log) {
      const before = structuredClone(first);
      const a = step(first, commands), b = step(replay, commands);
      expect(first).toEqual(before);
      expect(a).toEqual(b);
      first = a.state;
      replay = b.state;
      for (const player of Object.values(first.players)) {
        expect(Number.isSafeInteger(player.position.x) && Number.isSafeInteger(player.position.y)).toBe(true);
        if (player.alive) expect(canOccupy(player.position, first.config.player.hitboxSize, first.map, first.bombs, player.id)).toBe(true);
      }
      for (const flame of Object.values(first.flames)) expect(first.map.tiles[flame.cell.y]![flame.cell.x]).not.toBe('wall');
      const bombCells = Object.values(first.bombs).map(bomb => `${bomb.cell.x}:${bomb.cell.y}`);
      expect(new Set(bombCells).size).toBe(bombCells.length);
    }
  });
  it('does not depend on commands object insertion order', () => {
    const state = createGame(DEFAULT_CONFIG, 888, ['p1', 'p2']);
    const commands: PlayerCommands = { p1: { direction: 'right', placeBomb: true }, p2: { direction: 'down', placeBomb: true } };
    expect(step(state, commands)).toEqual(step(state, Object.fromEntries(Object.entries(commands).reverse())));
  });
});
