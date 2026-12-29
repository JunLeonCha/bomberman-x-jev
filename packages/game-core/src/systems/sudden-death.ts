import type { GameConfig, GameState, GridPosition } from '../types/index.js';

/** First wall lands at startTick; the last wall lands exactly at endTick. */
export function collapseTick(config: GameConfig, index: number, pathLength: number): number {
  const { startTick, endTick } = config.suddenDeath;
  return startTick + (pathLength <= 1 ? 0 : Math.floor(index * (endTick - startTick) / (pathLength - 1)));
}

export function warnedCells(state: Readonly<GameState>): GridPosition[] {
  const { collapsePath, nextCellIndex } = state.suddenDeath;
  const warned: GridPosition[] = [];
  for (let i = nextCellIndex; i < collapsePath.length; i++) {
    const at = collapseTick(state.config, i, collapsePath.length);
    if (at - state.config.suddenDeath.warningTicks > state.tick) break;
    if (at > state.tick) warned.push({ ...collapsePath[i]! });
  }
  return warned;
}
