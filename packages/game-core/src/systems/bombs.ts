import { cellKey, overlapsCell, worldToCell } from '../map/coordinates.js';
import type { FlameState, GameEvent, GameState, PlayerCommands, PlayerState } from '../types/index.js';

/**
 * Whether a flame kills a player. Fire always kills the player who lit it; with friendly fire off it spares
 * only the lighter's teammates. Flames without a recorded owner (old states) kill everybody.
 */
export function flameKills(state: Readonly<GameState>, player: Readonly<PlayerState>, flame: Readonly<FlameState>): boolean {
  if (state.config.teams.friendlyFire || player.team === null || !flame.ownerIds?.length) return true;
  return flame.ownerIds.some(ownerId => ownerId === player.id || state.players[ownerId]?.team !== player.team);
}

export function placeBombs(state: GameState, commands: PlayerCommands, events: GameEvent[]): void {
  for (const playerId of Object.keys(state.players).sort()) {
    const player = state.players[playerId]!;
    if (!player.alive || commands[playerId]?.placeBomb !== true) continue;
    const cell = worldToCell(player.position);
    if (state.map.tiles[cell.y]?.[cell.x] !== 'floor') continue;
    const active = Object.values(state.bombs);
    if (active.filter(bomb => bomb.ownerId === playerId).length >= player.stats.bombCapacity || active.some(bomb => cellKey(bomb.cell) === cellKey(cell))) continue;
    const id = `${state.matchId}:${state.tick}:${playerId}`;
    state.bombs[id] = {
      id, ownerId: playerId, cell, placedAtTick: state.tick,
      explodeAtTick: state.tick + state.config.bomb.fuseTicks,
      blastRange: player.stats.blastRange, ownerCanExit: true,
    };
    events.push({ type: 'bomb:placed', tick: state.tick, bombId: id, playerId });
  }
}

/** Entire chain closure is traced before any crate is removed. */
export function resolveExplosions(state: GameState, events: GameEvent[], touchedExistingFlames: ReadonlySet<string> = new Set()): void {
  const obstacleTiles = state.map.tiles;
  const bombs = Object.values(state.bombs).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const bombsAtCell = new Map(bombs.map(bomb => [cellKey(bomb.cell), bomb]));
  const queued = new Set(bombs.filter(bomb => bomb.explodeAtTick <= state.tick || state.flames[cellKey(bomb.cell)] !== undefined).map(bomb => bomb.id));
  const resolved = new Set<string>();
  const hitCells = new Set<string>();
  const lighters = new Map<string, Set<string>>();
  const crates = new Set<string>();
  while (queued.size > 0) {
    const id = [...queued].sort()[0]!;
    queued.delete(id);
    if (resolved.has(id)) continue;
    resolved.add(id);
    const bomb = state.bombs[id]!;
    const hit = (x: number, y: number) => {
      const key = cellKey({ x, y });
      hitCells.add(key);
      const owners = lighters.get(key) ?? new Set<string>();
      owners.add(bomb.ownerId);
      lighters.set(key, owners);
      const other = bombsAtCell.get(key);
      if (other && !resolved.has(other.id)) queued.add(other.id);
      if (obstacleTiles[y]![x] === 'crate') crates.add(key);
    };
    hit(bomb.cell.x, bomb.cell.y);
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      for (let distance = 1; distance <= bomb.blastRange; distance++) {
        const x = bomb.cell.x + dx * distance, y = bomb.cell.y + dy * distance;
        const tile = obstacleTiles[y]?.[x];
        if (tile === undefined || tile === 'wall') break;
        hit(x, y);
        if (tile === 'crate') break;
      }
    }
  }
  for (const id of [...resolved].sort()) {
    delete state.bombs[id];
    events.push({ type: 'bomb:exploded', tick: state.tick, bombId: id });
  }
  for (const key of [...hitCells].sort()) {
    const [x, y] = key.split(':').map(Number) as [number, number];
    const expiresAtTick = Math.max(state.flames[key]?.expiresAtTick ?? 0, state.tick + state.config.bomb.flameTicks);
    const ownerIds = [...new Set([...(state.flames[key]?.ownerIds ?? []), ...lighters.get(key)!])].sort();
    state.flames[key] = { cell: { x, y }, expiresAtTick, ownerIds };
  }
  for (const key of [...crates].sort()) {
    const [x, y] = key.split(':').map(Number) as [number, number];
    state.map.tiles[y]![x] = 'floor';
    const kind = state.hiddenPowerUps[key];
    if (kind) state.pendingPowerUps[key] = kind;
    delete state.hiddenPowerUps[key];
    events.push({ type: 'crate:destroyed', tick: state.tick, cell: { x, y } });
  }
  // Existing flames remain lethal and destroy newly encountered visible items too.
  for (const key of Object.keys(state.flames)) delete state.powerUps[key];
  for (const id of Object.keys(state.players).sort()) {
    const player = state.players[id]!;
    if (player.alive && (touchedExistingFlames.has(id) || Object.values(state.flames).some(flame => overlapsCell(player.position, state.config.player.hitboxSize, flame.cell) && flameKills(state, player, flame)))) {
      player.alive = false;
      events.push({ type: 'player:eliminated', tick: state.tick, playerId: id });
    }
  }
}
