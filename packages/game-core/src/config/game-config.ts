import { DEFAULT_MAP_LAYOUT, isMapLayoutId } from '../map/layouts.js';
import { TILE_UNITS, type GameConfig } from '../types/index.js';

function freezeConfig(config: GameConfig): GameConfig {
  Object.freeze(config.player);
  Object.freeze(config.bomb);
  Object.freeze(config.suddenDeath);
  Object.freeze(config.ghost);
  Object.freeze(config.virus);
  Object.freeze(config.teams);
  Object.freeze(config.powerUp.weights);
  Object.freeze(config.powerUp);
  return Object.freeze(config);
}

const DEFAULT_GHOST = { speed: 120, throwDistance: 3, flightTicks: 15, blastRange: 2 };
const DEFAULT_VIRUS = { speed: 60, immunityTicks: 60 };
const DEFAULT_TEAMS = { friendlyFire: true, underdogBonus: 1 };

export const DEFAULT_CONFIG: GameConfig = freezeConfig({
  mapWidth: 13, mapHeight: 11, tickRate: 30, crateDensity: 0.58,
  player: { hitboxSize: 640, initialSpeed: 90, speedBonus: 10, maxSpeed: 120 },
  bomb: { fuseTicks: 60, flameTicks: 15, initialCapacity: 1, maxCapacity: 5, initialRange: 2, maxRange: 6 },
  suddenDeath: { startTick: 3_600, endTick: 5_400, warningTicks: 15 },
  powerUp: { dropChance: 0.25, weights: { bombUp: 0.4, fireUp: 0.4, speedUp: 0.2, virus: 0.1 } },
  ghost: { speed: 120, throwDistance: 3, flightTicks: 15, blastRange: 2 },
  virus: { speed: 60, immunityTicks: 60 },
  teams: { friendlyFire: true, underdogBonus: 1 },
});

/** Validate once at the aggregate boundary; own and freeze the configuration. */
export function validateConfig(input: GameConfig): GameConfig {
  const config: GameConfig = {
    ...input, crateDensity: input.crateDensity ?? 0.58, mapLayout: input.mapLayout ?? DEFAULT_MAP_LAYOUT,
    player: { ...input.player }, bomb: { ...input.bomb }, suddenDeath: { ...input.suddenDeath },
    powerUp: { ...input.powerUp, weights: { ...input.powerUp.weights } },
    // Configurations written before these rules existed keep working with the documented defaults.
    ghost: { ...DEFAULT_GHOST, ...input.ghost }, virus: { ...DEFAULT_VIRUS, ...input.virus }, teams: { ...DEFAULT_TEAMS, ...input.teams },
  };
  const positive = (value: number, name: string) => {
    if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
  };
  if (!isMapLayoutId(config.mapLayout)) throw new Error('Unknown map layout');
  if (config.mapWidth !== 13 || config.mapHeight !== 11) throw new Error('V1 map must be 13 × 11');
  positive(config.tickRate, 'tickRate');
  for (const [key, value] of Object.entries(config.player)) positive(value, `player.${key}`);
  for (const [key, value] of Object.entries(config.bomb)) positive(value, `bomb.${key}`);
  for (const [key, value] of Object.entries(config.ghost)) positive(value, `ghost.${key}`);
  for (const [key, value] of Object.entries(config.virus)) positive(value, `virus.${key}`);
  if (config.ghost.throwDistance < 1 || config.ghost.throwDistance > Math.min(config.mapWidth, config.mapHeight) - 3) throw new Error('ghost.throwDistance must land inside the arena');
  if (config.ghost.speed > TILE_UNITS) throw new Error('ghost.speed must stay below one tile per tick');
  if (typeof config.teams.friendlyFire !== 'boolean') throw new Error('teams.friendlyFire must be a boolean');
  if (!Number.isSafeInteger(config.teams.underdogBonus) || config.teams.underdogBonus < 0) throw new Error('teams.underdogBonus must be a nonnegative integer');
  positive(config.suddenDeath.startTick, 'suddenDeath.startTick');
  positive(config.suddenDeath.endTick, 'suddenDeath.endTick');
  if (!Number.isSafeInteger(config.suddenDeath.warningTicks) || config.suddenDeath.warningTicks < 0) {
    throw new Error('warningTicks must be a nonnegative integer');
  }
  if (config.player.hitboxSize >= TILE_UNITS || config.player.hitboxSize % 2 !== 0) {
    throw new Error('hitboxSize must be even and smaller than a tile');
  }
  if (config.player.initialSpeed > config.player.maxSpeed || config.bomb.initialCapacity > config.bomb.maxCapacity ||
      config.bomb.initialRange > config.bomb.maxRange) throw new Error('Initial stats cannot exceed their caps');
  if (config.suddenDeath.startTick >= config.suddenDeath.endTick) throw new Error('Sudden death must precede the deadline');
  if (config.suddenDeath.warningTicks > config.suddenDeath.startTick) throw new Error('Warning cannot precede tick zero');
  for (const value of [config.crateDensity!, config.powerUp.dropChance]) {
    if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error('Probabilities must be between zero and one');
  }
  const weights = Object.values(config.powerUp.weights);
  if (weights.some(value => !Number.isFinite(value) || value < 0) || weights.reduce((a, b) => a + b, 0) <= 0) {
    throw new Error('Power-up weights must be finite, nonnegative and have a positive sum');
  }
  return freezeConfig(config);
}
