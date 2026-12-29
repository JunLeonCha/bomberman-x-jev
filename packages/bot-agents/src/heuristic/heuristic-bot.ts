import { cellCenter, cellKey, mulberry32, lobLanding, ringDelta, ringLength, ringMoveDirection, ringOfCell, throwTarget, worldToCell, type Direction, type GameCommand, type GridPosition, type PublicBombState, type PublicGameSnapshot, type PublicPlayerState } from '@bomberman/game-core';
import type { BotObservation, CommandPolicy } from '../types';
import { NEUTRAL_COMMAND } from '../types';
import { blastCells, buildDangerMap, dangerous, firstDanger, markDanger, type DangerMap } from './danger';
import { distancesToCenter, reachableCells, type ReachableCell } from './pathfinding';
import { createPersonality, type BotPersonality, type Mood } from './personality';

export interface HeuristicOptions {
  fuseTicks?: number;
  flameTicks?: number;
  /** Drives every random choice of this bot. Must never be derived from the private map seed. */
  seed?: number;
  personality?: BotPersonality;
}

/** Long enough to plan across the whole arena; danger is still checked against arrival times. */
const PLAN_HORIZON = 600;
const BOMB_COOLDOWN = 30;
/** Ticks of pushing without moving before a step is abandoned. */
const STUCK_LIMIT = 6;
/** Ticks of standing still with no threat before the bot wanders: it must never look frozen. */
const IDLE_LIMIT = 15;
/** Bomb spots checked for an escape route per plan; keeps planning cheap on a busy server. */
const MAX_BOMB_CHECKS = 8;
/** Below this many ticks before a blast, instinct beats any reaction delay. */
const IMMINENT_TICKS = 30;

// Every step costs less than the reward for getting one cell closer to an opponent,
// otherwise a bot with nothing nearby has no reason to leave its current cell.
const STEP_COST = 3;
const HUNT_PER_CELL = 5;
const CRATE_VALUE = 40;
const OPPONENT_VALUE = 70;
const POWER_UP_VALUE = 150;
const CENTER_PER_CELL = 8;
/** A bomb still on its way back is worth less than one available now. */
const BOMB_OUT_FACTOR = 0.5;

/** An infected bot only cares about touching somebody, so it chases harder than any personality would. */
const INFECTED_HUNT = 2.5;
const CARRIER_RADIUS = 2;
/** How far ahead a carrier's surroundings count as hazardous. */
const CARRIER_HORIZON = 45;
const CARRIER_PENALTY = 60;
const TEAMMATE_PENALTY = 120;
/** Ticks a ship keeps its chosen spot before looking again, so it neither jitters nor reads minds. */
const SHIP_PLAN_TICKS = [20, 50] as const;

/** Players this bot is allowed to hurt: everybody, or the other team. */
const enemiesOf = (snapshot: PublicGameSnapshot, self: PublicPlayerState): PublicPlayerState[] =>
  snapshot.players.filter(player => player.alive && player.id !== self.id && (self.team === null || player.team !== self.team));
const teammatesOf = (snapshot: PublicGameSnapshot, self: PublicPlayerState): PublicPlayerState[] =>
  self.team === null ? [] : snapshot.players.filter(player => player.alive && player.id !== self.id && player.team === self.team);

const MOOD_EFFECT: Readonly<Record<Mood, { hunt: number; crates: number; loot: number }>> = {
  hunt: { hunt: 2, crates: 0.6, loot: 0.7 },
  farm: { hunt: 0.4, crates: 1.5, loot: 1 },
  loot: { hunt: 0.5, crates: 0.8, loot: 2 },
  roam: { hunt: 0.5, crates: 0.8, loot: 1 },
};

interface Plan { node: ReachableCell; bombValue: number; base: number }

/**
 * A goal-driven policy reading only public snapshots. Priorities, highest first:
 * 1. leave any cell a bomb will reach; 2. bomb a crate or opponent when a way out exists;
 * 3. walk to a rewarding safe cell anywhere in the arena; 4. never stay frozen.
 * What each bot finds rewarding depends on its personality and current mood, so two bots
 * do not think alike and a match does not repeat. Same seed and observations give the same
 * commands, which keeps tests reproducible; replays use the logged commands anyway.
 */
export class HeuristicBot implements CommandPolicy {
  readonly personality: BotPersonality;
  private readonly random: () => number;
  private waypoint: GridPosition | null = null;
  private escaping = false;
  private matchId: string | null = null;
  private lastBombTick = -1000;
  private lastPosition: { x: number; y: number } | null = null;
  private pushing = false;
  private stuckTicks = 0;
  private idleTicks = 0;
  private threatSince: number | null = null;
  private mood: Mood = 'farm';
  private moodUntil = 0;
  private goal: GridPosition | null = null;
  private goalUntil = 0;
  private bombRoll: { cell: string; wants: boolean } | null = null;
  /** Effective speed this tick: the virus slows its carrier below the stat. */
  private speed = 90;
  private ship: { cell: GridPosition; until: number; hits: number } | null = null;
  private readonly fuseTicks: number;
  private readonly flameTicks: number;

  constructor(options: HeuristicOptions = {}) {
    const seed = options.seed ?? 1;
    this.fuseTicks = options.fuseTicks ?? 60;
    this.flameTicks = options.flameTicks ?? 15;
    this.personality = options.personality ?? createPersonality('farmer', seed);
    this.random = mulberry32(seed);
  }

  decide(observation: BotObservation): GameCommand {
    const { snapshot, selfId, tick } = observation;
    const self = snapshot.players.find(player => player.id === selfId);
    if (!self || snapshot.phase !== 'playing') return { ...NEUTRAL_COMMAND };
    if (!self.alive) {
      if (!self.ghost) return { ...NEUTRAL_COMMAND };
      if (this.matchId !== snapshot.matchId) this.reset(snapshot.matchId);
      return this.flyShip(snapshot, self);
    }
    if (this.matchId !== snapshot.matchId) this.reset(snapshot.matchId);
    this.speed = self.virus ? Math.min(this.speed, snapshot.rules.virus.speed) : this.speed;
    this.trackMotion(self);

    const current = worldToCell(self.position);
    const danger = buildDangerMap(snapshot, [], this.flameTicks);
    this.avoidCarriers(danger, snapshot, self, tick);
    const threatened = this.noticeThreat(danger, current, tick);

    if (this.waypoint && this.keepWaypoint(snapshot, self, danger, threatened)) return this.walk(self, this.waypoint);
    this.waypoint = null;

    if (threatened) return this.flee(snapshot, self, current, danger);
    this.escaping = false;

    if (this.stuckTicks >= STUCK_LIMIT) { this.stuckTicks = 0; this.idleTicks = IDLE_LIMIT; this.goal = null; }
    this.updateMood(tick);
    const available = this.bombAvailable(snapshot, self);
    if (available && this.centered(self, current) && this.bombWorthwhile(snapshot, self, current)
      && this.wantsBomb(current) && this.canEscapeBomb(snapshot, self, current, tick)) {
      this.lastBombTick = tick;
      this.idleTicks = 0;
      this.pushing = false;
      this.goal = null;
      this.threatSince = tick - 1000; // Nobody needs time to notice their own bomb.
      return { direction: null, placeBomb: true };
    }

    const reachable = reachableCells(snapshot, current, this.speed, danger, PLAN_HORIZON)
      .filter(node => this.safeToStop(danger, node) && this.safeFirstStep(danger, node, tick));
    const target = this.chooseTarget(snapshot, self, reachable, available);
    if (!target || target.path.length < 2) {
      this.idleTicks++;
      this.pushing = false;
      return { ...NEUTRAL_COMMAND };
    }
    this.idleTicks = 0;
    this.waypoint = target.path[1]!;
    return this.walk(self, this.waypoint);
  }

  private reset(matchId: string): void {
    this.matchId = matchId;
    this.waypoint = null;
    this.escaping = false;
    this.lastBombTick = -1000;
    this.lastPosition = null;
    this.pushing = false;
    this.stuckTicks = 0;
    this.idleTicks = 0;
    this.threatSince = null;
    this.moodUntil = 0;
    this.goal = null;
    this.bombRoll = null;
    this.ship = null;
  }

  /** A healthy bot keeps a cell away from anyone carrying the virus, as it would from a flame. */
  private avoidCarriers(danger: DangerMap, snapshot: PublicGameSnapshot, self: PublicPlayerState, tick: number): void {
    if (self.virus) return;
    for (const player of snapshot.players) {
      if (!player.alive || !player.virus || player.id === self.id) continue;
      const at = worldToCell(player.position);
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) markDanger(danger, { x: at.x + dx, y: at.y + dy }, tick, tick + CARRIER_HORIZON);
    }
  }

  private safetyWindow(): number { return this.fuseTicks + this.flameTicks; }

  private between(min: number, max: number): number { return min + Math.floor(this.random() * (max - min + 1)); }

  private trackMotion(self: PublicPlayerState): void {
    const moved = !this.lastPosition || this.lastPosition.x !== self.position.x || this.lastPosition.y !== self.position.y;
    this.stuckTicks = this.pushing && !moved ? this.stuckTicks + 1 : 0;
    this.lastPosition = { ...self.position };
  }

  private noticeThreat(danger: DangerMap, current: GridPosition, tick: number): boolean {
    if (!dangerous(danger, current, tick, tick + this.safetyWindow())) { this.threatSince = null; return false; }
    this.threatSince ??= tick;
    return tick - this.threatSince >= this.personality.reactionTicks || firstDanger(danger, current, tick) - tick < IMMINENT_TICKS;
  }

  private updateMood(tick: number): void {
    if (tick < this.moodUntil) return;
    const entries = Object.entries(this.personality.moods) as [Mood, number][];
    let roll = this.random() * entries.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [mood, weight] of entries) {
      roll -= weight;
      if (roll <= 0) { this.mood = mood; break; }
    }
    this.moodUntil = tick + this.between(90, 300);
    this.goal = null;
  }

  private keepWaypoint(snapshot: PublicGameSnapshot, self: PublicPlayerState, danger: DangerMap, threatened: boolean): boolean {
    const waypoint = this.waypoint!;
    const center = cellCenter(waypoint);
    const reached = Math.abs(center.x - self.position.x) <= this.speed / 2 && Math.abs(center.y - self.position.y) <= this.speed / 2;
    if (reached || this.stuckTicks >= STUCK_LIMIT) return false;
    // A step planned before a new threat appeared may lead the wrong way.
    if (threatened && !this.escaping) return false;
    if (snapshot.map.tiles[waypoint.y]?.[waypoint.x] !== 'floor') return false;
    if (snapshot.bombs.some(bomb => cellKey(bomb.cell) === cellKey(waypoint))) return false;
    return !dangerous(danger, waypoint, snapshot.tick, snapshot.tick + Math.ceil(1000 / this.speed) + 3);
  }

  private walk(self: PublicPlayerState, waypoint: GridPosition): GameCommand {
    const direction = this.directionTo(self, waypoint);
    this.pushing = direction !== null;
    return { direction, placeBomb: false };
  }

  private flee(snapshot: PublicGameSnapshot, self: PublicPlayerState, current: GridPosition, danger: DangerMap): GameCommand {
    this.escaping = true;
    this.idleTicks = 0;
    this.goal = null;
    const until = snapshot.tick + this.safetyWindow();
    const reachable = reachableCells(snapshot, current, this.speed, danger, this.safetyWindow());
    const safe = reachable.filter(node => node.path.length > 1 && !dangerous(danger, node.cell, node.arrival, until));
    const travel = Math.ceil(1000 / this.speed) + 1;
    // Any safe cell about as close as the nearest will do: bots must not all run the same way.
    const nearest = safe.length ? Math.min(...safe.map(node => node.arrival)) : 0;
    const pool = safe.filter(node => node.arrival <= nearest + travel);
    const escape = pool[this.between(0, Math.max(0, pool.length - 1))]
      // No safe cell at all: buy as much time as possible.
      ?? [...reachable].sort((left, right) => firstDanger(danger, right.cell, right.arrival) - firstDanger(danger, left.cell, left.arrival))[0];
    if (!escape || escape.path.length < 2) { this.pushing = false; return { ...NEUTRAL_COMMAND }; }
    this.waypoint = escape.path[1]!;
    return this.walk(self, this.waypoint);
  }

  private bombAvailable(snapshot: PublicGameSnapshot, self: PublicPlayerState): boolean {
    return snapshot.bombs.filter(bomb => bomb.ownerId === self.id).length < self.stats.bombCapacity && snapshot.tick - this.lastBombTick >= BOMB_COOLDOWN;
  }

  private centered(self: PublicPlayerState, cell: GridPosition): boolean {
    const center = cellCenter(cell);
    return Math.abs(center.x - self.position.x) <= 100 && Math.abs(center.y - self.position.y) <= 100;
  }

  /** Crates an existing bomb will already destroy are worth nothing: no bombing them twice. */
  private doomedCrates(snapshot: PublicGameSnapshot): Set<string> {
    const doomed = new Set<string>();
    for (const bomb of snapshot.bombs) for (const cell of blastCells(snapshot, bomb.cell, bomb.blastRange)) {
      if (snapshot.map.tiles[cell.y]?.[cell.x] === 'crate') doomed.add(cellKey(cell));
    }
    return doomed;
  }

  private bombTargets(snapshot: PublicGameSnapshot, self: PublicPlayerState, cell: GridPosition, doomed: ReadonlySet<string>): { crates: number; opponents: number; teammates: number } {
    const rays = blastCells(snapshot, cell, self.stats.blastRange);
    const keys = new Set(rays.map(cellKey));
    const crates = rays.filter(ray => snapshot.map.tiles[ray.y]?.[ray.x] === 'crate' && !doomed.has(cellKey(ray))).length;
    const inBlast = (player: PublicPlayerState): boolean => keys.has(cellKey(worldToCell(player.position)));
    const opponents = enemiesOf(snapshot, self).filter(inBlast).length;
    // With friendly fire off a teammate is safe, so only the bot itself has to worry about its own flames.
    const teammates = snapshot.rules.friendlyFire ? teammatesOf(snapshot, self).filter(inBlast).length : 0;
    return { crates, opponents, teammates };
  }

  private bombWorthwhile(snapshot: PublicGameSnapshot, self: PublicPlayerState, cell: GridPosition): boolean {
    if (snapshot.bombs.some(bomb => cellKey(bomb.cell) === cellKey(cell))) return false;
    const { crates, opponents, teammates } = this.bombTargets(snapshot, self, cell, this.doomedCrates(snapshot));
    return crates + opponents > 0 && teammates === 0;
  }

  /** Rolled once per cell, otherwise a reluctant bot would just retry on the next tick. */
  private wantsBomb(cell: GridPosition): boolean {
    const key = cellKey(cell);
    if (this.bombRoll?.cell !== key) this.bombRoll = { cell: key, wants: this.random() < this.personality.eagerness };
    return this.bombRoll.wants;
  }

  /** Simulates the bomb at the moment the bot would reach `cell`, and looks for a way out. */
  private canEscapeBomb(snapshot: PublicGameSnapshot, self: PublicPlayerState, cell: GridPosition, at: number): boolean {
    const proposed: PublicBombState = {
      id: 'hypothetical', ownerId: self.id, cell, placedAtTick: at, explodeAtTick: at + this.fuseTicks, blastRange: self.stats.blastRange,
    };
    const future: PublicGameSnapshot = { ...snapshot, tick: at, bombs: [...snapshot.bombs, proposed] };
    const danger = buildDangerMap(future, [], this.flameTicks);
    return reachableCells(future, cell, this.speed, danger, this.fuseTicks - this.personality.escapeMargin)
      .some(node => node.path.length > 1 && !dangerous(danger, node.cell, at, at + this.safetyWindow()));
  }

  /** The bot must be able to stand on its destination, as a threat there would send it straight back. */
  private safeToStop(danger: DangerMap, node: ReachableCell): boolean {
    return !dangerous(danger, node.cell, node.arrival, node.arrival + this.safetyWindow());
  }

  private safeFirstStep(danger: DangerMap, node: ReachableCell, tick: number): boolean {
    if (node.path.length < 2) return true;
    const steps = node.path.length - 1;
    const arrival = tick + Math.round((node.arrival - tick) / steps);
    return !dangerous(danger, node.path[1]!, arrival, arrival + this.safetyWindow());
  }

  private chooseTarget(snapshot: PublicGameSnapshot, self: PublicPlayerState, reachable: ReachableCell[], available: boolean): ReachableCell | undefined {
    if (this.idleTicks >= IDLE_LIMIT) { this.goal = null; return this.pickNearby(reachable); }
    // Holding a goal for a moment is what makes noise look like intent rather than jitter.
    if (this.goal && snapshot.tick < this.goalUntil) {
      const key = cellKey(this.goal);
      const held = reachable.find(node => cellKey(node.cell) === key);
      if (held && held.path.length > 1) return held;
    }
    const closing = snapshot.tick >= snapshot.suddenDeath.startTick - 300;
    const target = this.mood === 'roam' && !closing ? this.pickFar(reachable) ?? this.bestGoal(snapshot, self, reachable, available, closing) : this.bestGoal(snapshot, self, reachable, available, closing);
    this.goal = target && target.path.length > 1 ? target.cell : null;
    this.goalUntil = snapshot.tick + this.between(30, 120);
    return target;
  }

  private bestGoal(snapshot: PublicGameSnapshot, self: PublicPlayerState, reachable: ReachableCell[], available: boolean, closing: boolean): ReachableCell | undefined {
    const doomed = this.doomedCrates(snapshot);
    const bombed = new Set(snapshot.bombs.map(bomb => cellKey(bomb.cell)));
    const powerUps = new Set(snapshot.powerUps.filter(powerUp => powerUp.kind !== 'virus').map(powerUp => cellKey(powerUp.cell)));
    // Carriers are walked around unless the bot is a carrier itself: it wants to pass the virus on.
    const opponents = enemiesOf(snapshot, self).filter(player => self.virus || !player.virus).map(player => worldToCell(player.position));
    const carriers = snapshot.players.filter(player => player.alive && player.virus && player.id !== self.id).map(player => worldToCell(player.position));
    const toCenter = closing ? distancesToCenter(snapshot) : null;
    const effect = MOOD_EFFECT[this.mood];
    const { personality } = this;
    const cratesLeft = snapshot.map.tiles.some(row => row.includes('crate'));
    // Once the crates are gone, fighting is the only thing left to do, whatever the personality.
    const wanted = cratesLeft ? personality.hunt * effect.hunt : Math.max(1, personality.hunt * effect.hunt);
    // But as the arena closes, reaching the middle beats any chase.
    const hunt = self.virus ? Math.max(wanted, INFECTED_HUNT) : closing ? Math.min(1, wanted) : wanted;
    const crateValue = CRATE_VALUE * personality.crates * effect.crates;
    const opponentValue = OPPONENT_VALUE * personality.hunt * effect.hunt;
    const lootValue = POWER_UP_VALUE * personality.loot * effect.loot;

    const plans: Plan[] = reachable.map(node => {
      const { x, y } = node.cell;
      const nearest = opponents.length ? Math.min(...opponents.map(cell => Math.abs(cell.x - x) + Math.abs(cell.y - y))) : 0;
      const center = toCenter?.get(cellKey(node.cell)) ?? 0;
      const base = (powerUps.has(cellKey(node.cell)) ? lootValue : 0)
        - (node.path.length - 1) * STEP_COST - nearest * HUNT_PER_CELL * hunt - center * CENTER_PER_CELL
        - (!self.virus && carriers.some(carrier => Math.abs(carrier.x - x) + Math.abs(carrier.y - y) <= CARRIER_RADIUS) ? CARRIER_PENALTY : 0)
        + this.random() * personality.noise;
      const targets = bombed.has(cellKey(node.cell)) ? { crates: 0, opponents: 0, teammates: 0 } : this.bombTargets(snapshot, self, node.cell, doomed);
      const bombValue = Math.max(0, targets.crates * crateValue + targets.opponents * opponentValue - targets.teammates * TEAMMATE_PENALTY) * (available ? 1 : BOMB_OUT_FACTOR);
      return { node, base, bombValue };
    });
    plans.sort((left, right) => (right.base + right.bombValue) - (left.base + left.bombValue));

    let checks = 0;
    for (const plan of plans) {
      if (plan.bombValue <= 0) return plan.node;
      if (checks++ >= MAX_BOMB_CHECKS) break;
      // A spot with no way out is worthless, however many crates it would hit.
      if (this.canEscapeBomb(snapshot, self, plan.node.cell, plan.node.arrival)) return plan.node;
    }
    return plans.sort((left, right) => right.base - left.base)[0]?.node;
  }

  /**
   * Piloting an eliminated player's ship: choose a border cell whose landing spot would catch opponents (never a
   * teammate when that would hurt), fly there along the border, and throw once the bomb is in hand.
   * The choice is kept for a few ticks and is noisy, so ships do not all snipe the same instant.
   */
  private flyShip(snapshot: PublicGameSnapshot, self: PublicPlayerState): GameCommand {
    const ghost = self.ghost!;
    const { width, height } = snapshot.map;
    if (!this.ship || snapshot.tick >= this.ship.until) this.ship = this.planShip(snapshot, self);
    const plan = this.ship;
    const here = worldToCell(self.position);
    const ring = ringOfCell(plan.cell, width, height);
    if (ring === null) return { ...NEUTRAL_COMMAND };
    const arrived = here.x === plan.cell.x && here.y === plan.cell.y;
    if (arrived && ghost.hasBomb && plan.hits > 0) {
      this.ship = null; // plan afresh next tick: whatever was there has moved on
      return { direction: null, placeBomb: true };
    }
    const length = ringLength(width, height);
    const delta = ((ring - ghost.ring + length / 2) % length + length) % length - length / 2;
    if (arrived || Math.abs(delta) < this.speed / 2) return { ...NEUTRAL_COMMAND };
    const direction = ringMoveDirection(ghost.ring, delta > 0 ? 1 : -1, width, height);
    return ringDelta(ghost.ring, direction, width, height) === 0 ? { ...NEUTRAL_COMMAND } : { direction, placeBomb: false };
  }

  private planShip(snapshot: PublicGameSnapshot, self: PublicPlayerState): { cell: GridPosition; until: number; hits: number } {
    const { width, height } = snapshot.map;
    const { throwDistance, blastRange } = snapshot.rules.ghost;
    const length = ringLength(width, height);
    const enemies = enemiesOf(snapshot, self).map(player => worldToCell(player.position));
    const mates = snapshot.rules.friendlyFire ? teammatesOf(snapshot, self).map(player => cellKey(worldToCell(player.position))) : [];
    const taken = new Set([...snapshot.bombs.map(bomb => cellKey(bomb.cell)), ...snapshot.lobs.map(lob => cellKey(lob.target))]);
    let best: { cell: GridPosition; score: number; hits: number } | null = null;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const cell = { x, y };
      const aimed = throwTarget(cell, width, height, throwDistance);
      // A bomb that meets a wall or another bomb bounces back: what counts is where it really comes down.
      const target = aimed && lobLanding(snapshot.map.tiles, taken, cell, aimed);
      if (!target) continue;
      const blast = new Set(blastCells(snapshot, target, blastRange).map(cellKey));
      const hits = enemies.filter(enemy => blast.has(cellKey(enemy))).length;
      const hurt = mates.filter(mate => blast.has(mate)).length;
      const ring = ringOfCell(cell, width, height)!;
      const gap = Math.abs(ring - self.ghost!.ring);
      const away = Math.min(gap, length - gap) / 1000;
      const nearest = enemies.length ? Math.min(...enemies.map(enemy => Math.abs(enemy.x - target.x) + Math.abs(enemy.y - target.y))) : 0;
      const score = hits * 40 - hurt * 80 - away * 1.5 - (hits === 0 ? nearest * 3 : 0) + this.random() * this.personality.noise;
      if (!best || score > best.score) best = { cell, score, hits: hits - (hurt > 0 ? hits : 0) };
    }
    return { cell: best?.cell ?? worldToCell(self.position), hits: best?.hits ?? 0, until: snapshot.tick + this.between(...SHIP_PLAN_TICKS) };
  }

  private pickNearby(reachable: ReachableCell[]): ReachableCell | undefined {
    const nearby = reachable.filter(node => node.path.length > 1 && node.path.length <= 5);
    return nearby[this.between(0, Math.max(0, nearby.length - 1))];
  }

  private pickFar(reachable: ReachableCell[]): ReachableCell | undefined {
    const far = reachable.filter(node => node.path.length >= 4);
    return far[this.between(0, Math.max(0, far.length - 1))];
  }

  private directionTo(self: PublicPlayerState, cell: GridPosition): Direction | null {
    const target = cellCenter(cell);
    const current = worldToCell(self.position);
    const dx = target.x - self.position.x;
    const dy = target.y - self.position.y;
    // Recenter the perpendicular axis before taking a corner; the server still owns collision.
    const horizontal = cell.x !== current.x || (cell.y === current.y && Math.abs(dx) >= Math.abs(dy));
    if (horizontal && Math.abs(dy) > this.speed / 2) return dy > 0 ? 'down' : 'up';
    if (!horizontal && Math.abs(dx) > this.speed / 2) return dx > 0 ? 'right' : 'left';
    if (horizontal && Math.abs(dx) > this.speed / 2) return dx > 0 ? 'right' : 'left';
    if (Math.abs(dy) > this.speed / 2) return dy > 0 ? 'down' : 'up';
    return null;
  }
}
