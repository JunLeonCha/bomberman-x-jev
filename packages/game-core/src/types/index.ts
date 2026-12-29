import type { MapLayoutId } from '../map/layouts.js';
export const TILE_UNITS = 1_000;
export type PlayerId = string;
export type BombId = string;
export type Direction = 'up' | 'down' | 'left' | 'right';
/** `virus` is a malus: picking it up infects the player. */
export type PowerUpKind = 'bomb-up' | 'fire-up' | 'speed-up' | 'virus';
export type TeamId = number;
export type TileKind = 'floor' | 'wall' | 'crate';
export interface GridPosition { x: number; y: number }
export interface WorldPosition { x: number; y: number }

export interface GameConfig {
  mapWidth: number;
  mapHeight: number;
  tickRate: number;
  crateDensity?: number;
  /** Fixed-wall pattern; defaults to the classic pillars. */
  mapLayout?: MapLayoutId;
  player: { hitboxSize: number; initialSpeed: number; speedBonus: number; maxSpeed: number };
  bomb: { fuseTicks: number; flameTicks: number; initialCapacity: number; maxCapacity: number; initialRange: number; maxRange: number };
  suddenDeath: { startTick: number; endTick: number; warningTicks: number };
  powerUp: { dropChance: number; weights: { bombUp: number; fireUp: number; speedUp: number; virus?: number } };
  /** The ship an eliminated player pilots along the border of the arena. */
  ghost: { speed: number; throwDistance: number; flightTicks: number; blastRange: number };
  /** Permanent malus: slows its carrier and jumps to whoever the carrier touches. */
  virus: { speed: number; immunityTicks: number };
  teams: { friendlyFire: boolean; /** Extra bombs and range for members of a team smaller than the largest one. */ underdogBonus: number };
}

export interface GameMap { width: number; height: number; tiles: TileKind[][] }
/** Bonuses that actually changed a stat; they are scattered again on the map when the player is eliminated. */
export interface PlayerBonuses { bombUp: number; fireUp: number; speedUp: number }
/**
 * An eliminated player's ship. `ring` is the distance travelled clockwise along the border, from the top-left corner,
 * in world units; the ship's `position` is always derived from it.
 */
/** `hasBomb` is false from a throw until that bomb has exploded (or was lost): the next one is back in hand right then. */
export interface GhostState { ring: number; hasBomb: boolean }
export interface PlayerState {
  id: PlayerId;
  position: WorldPosition;
  facing: Direction;
  alive: boolean;
  stats: { speed: number; bombCapacity: number; blastRange: number };
  /** Null outside team matches. */
  team: TeamId | null;
  bonuses: PlayerBonuses;
  virus: boolean;
  /** Last tick, exclusive, up to which a freshly cured player cannot be reinfected. */
  immuneUntilTick: number;
  /** Set once the player has been eliminated; null while alive. */
  ghost: GhostState | null;
}
/** What every client and bot may know about a ship; the recharge timer stays private (the animation is the cue). */
export interface PublicGhostState { ring: number; hasBomb: boolean }
export interface PublicPlayerState {
  id: PlayerId;
  position: WorldPosition;
  facing: Direction;
  alive: boolean;
  stats: PlayerState['stats'];
  team: TeamId | null;
  virus: boolean;
  ghost: PublicGhostState | null;
}
export interface BombState {
  id: BombId;
  ownerId: PlayerId;
  cell: GridPosition;
  placedAtTick: number;
  explodeAtTick: number;
  blastRange: number;
  ownerCanExit: boolean;
}
export type PublicBombState = Omit<BombState, 'ownerCanExit'>;
export interface PublicFlameState { cell: GridPosition; expiresAtTick: number }
/** `ownerIds` (whose bombs lit the cell) only matters for friendly fire and is never published. */
export interface FlameState extends PublicFlameState { ownerIds?: PlayerId[] }
/** A ghost's bomb in the air: it becomes a normal bomb on `target` at `landAtTick`. */
export interface LobbedBombState {
  id: BombId;
  ownerId: PlayerId;
  from: GridPosition;
  /** The cell the bomb was thrown at. When it is not free the bomb bounces off it and `target` is where it really lands. */
  aimed: GridPosition;
  target: GridPosition;
  launchedAtTick: number;
  landAtTick: number;
  explodeAtTick: number;
  blastRange: number;
}
export interface PowerUpState { cell: GridPosition; kind: PowerUpKind }
export interface SuddenDeathState { nextCellIndex: number; collapsePath: GridPosition[] }
/** `winnerId` is the first surviving member (by id) when a team wins; `winnerTeam` is only present in team matches. */
export interface GameResult { winnerId: PlayerId | null; reason: 'last-survivor' | 'draw'; winnerTeam?: TeamId }
export interface GameState {
  schemaVersion: number;
  matchId: string;
  seed: number;
  tick: number;
  phase: 'playing' | 'finished';
  config: GameConfig;
  map: GameMap;
  players: Record<PlayerId, PlayerState>;
  bombs: Record<BombId, BombState>;
  lobs: Record<BombId, LobbedBombState>;
  flames: Record<string, FlameState>;
  powerUps: Record<string, PowerUpState>;
  hiddenPowerUps: Record<string, PowerUpKind>;
  pendingPowerUps: Record<string, PowerUpKind>;
  suddenDeath: SuddenDeathState;
  result: GameResult | null;
}
export interface PublicGameSnapshot {
  schemaVersion: number;
  matchId: string;
  tick: number;
  phase: 'playing' | 'finished';
  map: GameMap;
  players: PublicPlayerState[];
  bombs: PublicBombState[];
  lobs: LobbedBombState[];
  flames: PublicFlameState[];
  powerUps: PowerUpState[];
  /** The few rules a client or bot needs to reason about the ship's bombs and team fire. */
  rules: { friendlyFire: boolean; virus: { speed: number }; ghost: { throwDistance: number; blastRange: number; flightTicks: number } };
  suddenDeath: { startTick: number; endTick: number; warnedCells: GridPosition[] };
  result: GameResult | null;
}
/** `secondary` is another held direction, used only when `direction` goes nowhere (diagonal presses). */
export interface GameCommand { direction: Direction | null; placeBomb: boolean; secondary?: Direction | null }
export type PlayerCommands = Readonly<Record<PlayerId, GameCommand>>;
export type GameEvent =
  | { type: 'bomb:placed'; tick: number; bombId: BombId; playerId: PlayerId }
  | { type: 'bomb:exploded'; tick: number; bombId: BombId }
  | { type: 'crate:destroyed'; tick: number; cell: GridPosition }
  | { type: 'powerup:revealed'; tick: number; cell: GridPosition; kind: PowerUpKind }
  | { type: 'powerup:collected'; tick: number; playerId: PlayerId; kind: PowerUpKind }
  | { type: 'powerup:dropped'; tick: number; playerId: PlayerId; cell: GridPosition; kind: PowerUpKind }
  | { type: 'virus:transmitted'; tick: number; fromId: PlayerId; toId: PlayerId }
  | { type: 'ghost:thrown'; tick: number; bombId: BombId; playerId: PlayerId; from: GridPosition; aimed: GridPosition; target: GridPosition }
  | { type: 'player:eliminated'; tick: number; playerId: PlayerId }
  | { type: 'sudden-death:warning'; tick: number; cell: GridPosition }
  | { type: 'sudden-death:crushed'; tick: number; cell: GridPosition }
  | { type: 'game:finished'; tick: number; winnerId: PlayerId | null };
export interface StepResult { state: GameState; events: GameEvent[] }
export interface GeneratedMap {
  map: GameMap;
  spawns: GridPosition[];
  hiddenPowerUps: Record<string, PowerUpKind>;
  collapsePath: GridPosition[];
}
