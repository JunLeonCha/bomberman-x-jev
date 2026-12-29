import { overlapsCell } from '../map/coordinates.js';
import type { GameEvent, GameState } from '../types/index.js';

export function revealAndCollectPowerUps(state: GameState, events: GameEvent[]): void {
  for (const key of Object.keys(state.pendingPowerUps).sort()) {
    if (state.flames[key]) continue;
    const [x, y] = key.split(':').map(Number) as [number, number];
    const kind = state.pendingPowerUps[key]!;
    delete state.pendingPowerUps[key];
    if (state.map.tiles[y]?.[x] !== 'floor') continue;
    const cell = { x, y };
    state.powerUps[key] = { cell, kind };
    events.push({ type: 'powerup:revealed', tick: state.tick, cell, kind });
  }
  // Player ID is the documented stable tie-break if two hitboxes touch the same item.
  for (const id of Object.keys(state.players).sort()) {
    const player = state.players[id]!;
    if (!player.alive) continue;
    for (const key of Object.keys(state.powerUps).sort()) {
      const powerUp = state.powerUps[key]!;
      if (!overlapsCell(player.position, state.config.player.hitboxSize, powerUp.cell)) continue;
      // Only a pickup that changed something counts as won: it is what comes back if the player is eliminated.
      if (powerUp.kind === 'bomb-up') {
        const next = Math.min(player.stats.bombCapacity + 1, state.config.bomb.maxCapacity);
        if (next > player.stats.bombCapacity) player.bonuses.bombUp++;
        player.stats.bombCapacity = next;
      }
      if (powerUp.kind === 'fire-up') {
        const next = Math.min(player.stats.blastRange + 1, state.config.bomb.maxRange);
        if (next > player.stats.blastRange) player.bonuses.fireUp++;
        player.stats.blastRange = next;
      }
      if (powerUp.kind === 'speed-up') {
        const next = Math.min(player.stats.speed + state.config.player.speedBonus, state.config.player.maxSpeed);
        if (next > player.stats.speed) player.bonuses.speedUp++;
        player.stats.speed = next;
      }
      if (powerUp.kind === 'virus') player.virus = true;
      delete state.powerUps[key];
      events.push({ type: 'powerup:collected', tick: state.tick, playerId: id, kind: powerUp.kind });
    }
  }
}
