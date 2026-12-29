import { warnedCells, type GameState, type PublicGameSnapshot } from '@bomberman/game-core';

/** Explicit visibility boundary: the seed can reveal hidden drops and must stay private. */
export function toPublicSnapshot(state: Readonly<GameState>): PublicGameSnapshot {
  return {
    schemaVersion: state.schemaVersion,
    matchId: state.matchId,
    tick: state.tick,
    phase: state.phase,
    map: { width: state.map.width, height: state.map.height, tiles: state.map.tiles.map(row => [...row]) },
    players: Object.values(state.players).map(player => ({
      id: player.id,
      position: { ...player.position },
      facing: player.facing,
      alive: player.alive,
      stats: { ...player.stats },
      team: player.team,
      virus: player.virus,
      ghost: player.ghost ? { ring: player.ghost.ring, hasBomb: player.ghost.hasBomb } : null,
    })),
    bombs: Object.values(state.bombs).map(bomb => ({
      id: bomb.id,
      ownerId: bomb.ownerId,
      cell: { ...bomb.cell },
      placedAtTick: bomb.placedAtTick,
      explodeAtTick: bomb.explodeAtTick,
      blastRange: bomb.blastRange,
    })),
    lobs: Object.values(state.lobs).map(lob => ({ ...lob, from: { ...lob.from }, target: { ...lob.target } })),
    flames: Object.values(state.flames).map(flame => ({ cell: { ...flame.cell }, expiresAtTick: flame.expiresAtTick })),
    powerUps: Object.values(state.powerUps).map(powerUp => ({ cell: { ...powerUp.cell }, kind: powerUp.kind })),
    rules: {
      friendlyFire: state.config.teams.friendlyFire,
      virus: { speed: state.config.virus.speed },
      ghost: { throwDistance: state.config.ghost.throwDistance, blastRange: state.config.ghost.blastRange, flightTicks: state.config.ghost.flightTicks },
    },
    suddenDeath: {
      startTick: state.config.suddenDeath.startTick,
      endTick: state.config.suddenDeath.endTick,
      warnedCells: warnedCells(state).map(cell => ({ ...cell })),
    },
    result: state.result ? { ...state.result } : null,
  };
}
