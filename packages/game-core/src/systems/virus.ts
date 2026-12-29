import type { GameEvent, GameState, PlayerState } from '../types/index.js';

const touching = (a: PlayerState, b: PlayerState, hitboxSize: number): boolean =>
  Math.abs(a.position.x - b.position.x) < hitboxSize && Math.abs(a.position.y - b.position.y) < hitboxSize;

/**
 * Contact passes the virus on: the carrier is cured, whoever it touched is infected. Only players alive at the
 * start of the pass can pass it on, and each carrier gives it to at most one player (first by id), so the result
 * never depends on the order in which pairs are examined.
 */
export function spreadVirus(state: GameState, events: GameEvent[]): void {
  const ids = Object.keys(state.players).sort();
  const carriers = ids.filter(id => state.players[id]!.alive && state.players[id]!.virus);
  for (const id of carriers) {
    const carrier = state.players[id]!;
    const victimId = ids.find(other => {
      const candidate = state.players[other]!;
      return other !== id && candidate.alive && !candidate.virus && state.tick >= candidate.immuneUntilTick
        && touching(carrier, candidate, state.config.player.hitboxSize);
    });
    if (victimId === undefined) continue;
    carrier.virus = false;
    carrier.immuneUntilTick = state.tick + state.config.virus.immunityTicks;
    state.players[victimId]!.virus = true;
    events.push({ type: 'virus:transmitted', tick: state.tick, fromId: id, toId: victimId });
  }
}
