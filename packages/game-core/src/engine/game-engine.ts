import { validateConfig } from '../config/game-config.js';
import { cellCenter, cellKey, overlapsCell, sweptOverlapsCell } from '../map/coordinates.js';
import { generateMap } from '../map/generate-map.js';
import { flameKills, placeBombs, resolveExplosions } from '../systems/bombs.js';
import { processEliminations } from '../systems/eliminations.js';
import { advanceGhosts, landLobbedBombs, rechargeGhosts } from '../systems/ghosts.js';
import { moveWithAssist } from '../systems/movement.js';
import { revealAndCollectPowerUps } from '../systems/power-ups.js';
import { collapseTick } from '../systems/sudden-death.js';
import { spreadVirus } from '../systems/virus.js';
import type { Direction, GameConfig, GameEvent, GameState, PlayerCommands, PlayerId, StepResult, TeamId } from '../types/index.js';

/**
 * `teams` makes it a team match: every player gets a team, there are at least two teams, teammates start side by side
 * (lowest team on the first corners) and members of a smaller team get the configured head start.
 */
export function createGame(input: GameConfig, seed: number, players: string[], matchId = 'headless-match', teams?: Readonly<Record<PlayerId, TeamId>>): GameState {
  const config = validateConfig(input);
  if (players.length < 2 || players.length > 4 || new Set(players).size !== players.length) throw new Error('A match requires 2–4 unique players');
  if (players.some(id => !id || id.length > 128 || ['__proto__', 'constructor', 'prototype'].includes(id))) throw new Error('Invalid player ID');
  if (!matchId || matchId.length > 256) throw new Error('Invalid match ID');
  if (teams) {
    if (players.some(id => !Number.isInteger(teams[id]) || teams[id]! < 0 || teams[id]! > 3)) throw new Error('Every player of a team match needs a team between 0 and 3');
    if (new Set(players.map(id => teams[id])).size < 2) throw new Error('A team match needs at least two teams');
  }
  const generated = generateMap(config, seed);
  // Teammates take consecutive corners; the original order breaks ties so a match without teams is unchanged.
  const spawnOrder = teams ? players.map((id, index) => ({ id, index })).sort((a, b) => teams[a.id]! - teams[b.id]! || a.index - b.index).map(entry => entry.id) : players;
  const sizes = new Map<number, number>();
  if (teams) for (const id of players) sizes.set(teams[id]!, (sizes.get(teams[id]!) ?? 0) + 1);
  const largest = Math.max(0, ...sizes.values());
  return {
    schemaVersion: 1, matchId, seed: seed >>> 0, tick: 0, phase: 'playing', config,
    map: generated.map,
    players: Object.fromEntries(players.map(id => {
      const team = teams ? teams[id]! : null;
      const underdog = team !== null && sizes.get(team)! < largest ? config.teams.underdogBonus : 0;
      return [id, {
        id, position: cellCenter(generated.spawns[spawnOrder.indexOf(id)]!), facing: 'down' as Direction, alive: true,
        stats: {
          speed: config.player.initialSpeed,
          bombCapacity: Math.min(config.bomb.maxCapacity, config.bomb.initialCapacity + underdog),
          blastRange: Math.min(config.bomb.maxRange, config.bomb.initialRange + underdog),
        },
        team, bonuses: { bombUp: 0, fireUp: 0, speedUp: 0 }, virus: false, immuneUntilTick: 0, ghost: null,
      }];
    })),
    bombs: {}, lobs: {}, flames: {}, powerUps: {}, hiddenPowerUps: generated.hiddenPowerUps, pendingPowerUps: {},
    suddenDeath: { nextCellIndex: 0, collapsePath: generated.collapsePath }, result: null,
  };
}

function advanceSuddenDeath(state: GameState, events: GameEvent[]): void {
  const { collapsePath } = state.suddenDeath;
  for (let i = state.suddenDeath.nextCellIndex; i < collapsePath.length; i++) {
    const at = collapseTick(state.config, i, collapsePath.length);
    if (at - state.config.suddenDeath.warningTicks === state.tick) events.push({ type: 'sudden-death:warning', tick: state.tick, cell: { ...collapsePath[i]! } });
  }
  while (state.suddenDeath.nextCellIndex < collapsePath.length) {
    const index = state.suddenDeath.nextCellIndex;
    if (collapseTick(state.config, index, collapsePath.length) > state.tick) break;
    const cell = collapsePath[index]!;
    state.suddenDeath.nextCellIndex++;
    const key = cellKey(cell);
    state.map.tiles[cell.y]![cell.x] = 'wall';
    delete state.flames[key];
    delete state.powerUps[key];
    delete state.hiddenPowerUps[key];
    delete state.pendingPowerUps[key];
    for (const bomb of Object.values(state.bombs)) if (cellKey(bomb.cell) === key) delete state.bombs[bomb.id];
    events.push({ type: 'sudden-death:crushed', tick: state.tick, cell: { ...cell } });
    for (const id of Object.keys(state.players).sort()) {
      const player = state.players[id]!;
      if (player.alive && overlapsCell(player.position, state.config.player.hitboxSize, cell)) {
        player.alive = false;
        events.push({ type: 'player:eliminated', tick: state.tick, playerId: id });
      }
    }
  }
}

/** Pure aggregate transition: no wall clock, randomness, network, renderer or async work. */
export function step(input: Readonly<GameState>, commands: PlayerCommands): StepResult {
  if (input.phase === 'finished') return { state: input as GameState, events: [] };
  const state: GameState = structuredClone(input);
  state.config = input.config;
  state.tick++;
  const events: GameEvent[] = [];
  const aliveBefore = new Set(Object.values(input.players).filter(player => player.alive).map(player => player.id));
  // Durations are half-open: an item expiring at t no longer acts during tick t.
  for (const key of Object.keys(state.flames)) if (state.flames[key]!.expiresAtTick <= state.tick) delete state.flames[key];
  const touchedExistingFlames = new Set<string>();
  for (const id of Object.keys(state.players).sort()) {
    const player = state.players[id]!;
    const valid = (value: unknown): Direction | null => typeof value === 'string' && ['up', 'down', 'left', 'right'].includes(value) ? value as Direction : null;
    const start = player.position;
    // The virus caps the speed of its carrier, whatever Speed Ups they collected.
    const walker = player.virus ? { ...player, stats: { ...player.stats, speed: Math.min(player.stats.speed, state.config.virus.speed) } } : player;
    const moved = moveWithAssist(walker, valid(commands[id]?.direction), valid(commands[id]?.secondary), state.map, state.bombs, state.config.player.hitboxSize);
    const direction = moved.direction;
    player.position = moved.position;
    if (player.alive && Object.values(state.flames).some(flame => sweptOverlapsCell(start, player.position, state.config.player.hitboxSize, flame.cell) && flameKills(state, player, flame))) touchedExistingFlames.add(id);
    if (player.alive && direction) player.facing = direction;
    for (const bomb of Object.values(state.bombs)) {
      if (bomb.ownerId === id && bomb.ownerCanExit && !overlapsCell(player.position, state.config.player.hitboxSize, bomb.cell)) bomb.ownerCanExit = false;
    }
  }
  advanceGhosts(state, commands, events);
  landLobbedBombs(state, events);
  placeBombs(state, commands, events);
  resolveExplosions(state, events, touchedExistingFlames);
  advanceSuddenDeath(state, events);
  rechargeGhosts(state);
  spreadVirus(state, events);
  revealAndCollectPowerUps(state, events);
  processEliminations(state, events, aliveBefore);
  // Ships never count: the match is over as soon as one player, or one team, is left standing.
  const alive = Object.values(state.players).filter(player => player.alive);
  const sides = new Set(alive.map(player => player.team === null ? `player:${player.id}` : `team:${player.team}`));
  if (sides.size <= 1 || state.tick >= state.config.suddenDeath.endTick) {
    const winner = sides.size === 1 ? [...alive].sort((a, b) => a.id < b.id ? -1 : 1)[0]! : null;
    const winnerId = winner?.id ?? null;
    state.phase = 'finished';
    state.result = { winnerId, reason: winnerId === null ? 'draw' : 'last-survivor', ...(winner && winner.team !== null ? { winnerTeam: winner.team } : {}) };
    events.push({ type: 'game:finished', tick: state.tick, winnerId });
  }
  return { state, events };
}
