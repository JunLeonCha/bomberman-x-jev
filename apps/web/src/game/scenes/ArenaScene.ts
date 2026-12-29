import Phaser from 'phaser';
import { lobLanding, throwTarget, worldToCell, type GameEvent, type GridPosition, type MapLayoutId, type PublicBombState, type PublicGameSnapshot, type PublicPlayerState, type TileKind } from '@bomberman/game-core';
import { assetPath, COLOR_PALETTES, defaultAppearance, type Appearance } from '@bomberman/protocol/appearance';
import { BOB_FACTOR, assetUrl, characterParts, type LayerRole } from '../assets';
import { blastPreview } from '../blast';
import { Particles } from '../effects/Particles';
import type { GameEventBus } from '../network/GameEventBus';
import { SnapshotBuffer } from '../network/SnapshotBuffer';

export const PLAYER_COLORS = COLOR_PALETTES.map(palette => Number.parseInt(palette.main.slice(1), 16));

const TILE = 48;
const TILE_SCALE = TILE / 96; // tiles are rasterised at 2× for crisp upscaling
/** Characters are rasterised at 3× (64 units → 192 px) and drawn about 52 game pixels wide. */
const CHAR_SCALE = 52 / 192;
const BOMB_SCALE = TILE / 128;
const FLAME_MASK = { up: 1, right: 2, down: 4, left: 8 } as const;
const FLAME_FRAMES = 3;
/** On-screen diameter in source pixels of the ring in fx/shockwave.svg once rasterised at 2×. */
const RING_PX = 232;
/** The inks of the board, see scripts/art/vector.ts. Everything drawn by code must read on pale paper. */
const INK = 0x211b1e;
const VERMILION = 0xe2401f;
const MUSTARD = 0xf4b41a;
const SHADOW_ALPHA = 0.24;
const SHARED_TILES = ['tiles/hazard.svg', 'tiles/powerup-bomb.svg', 'tiles/powerup-fire.svg', 'tiles/powerup-speed.svg', 'tiles/powerup-virus.svg'];
const THEMED = ['floor-0', 'floor-1', 'wall', 'crate'] as const;
const FX_ASSETS = ['fx/spark.svg', 'fx/smoke.svg', 'fx/shockwave.svg', 'fx/sparkle.svg', 'fx/puff.svg', 'fx/ghost.svg',
  'fx/debris-0.svg', 'fx/debris-1.svg', 'fx/debris-2.svg'];
/** Team markers under characters and ships: distinct from player colors, which are unique per room. */
export const TEAM_COLORS = [0x2458ad, 0xe2401f] as const;
const VIRUS_TINT = 0xb9e05a;
const SHIP_SCALE = TILE * 1.2 / 96;
/** How high a lobbed bomb climbs, in game pixels. */
const LOB_HEIGHT = 70;
/** Where the engine puts players, in tiles: the corners in this order (see `createGame`). */
const SPAWNS: readonly [number, number][] = [[1.5, 1.5], [11.5, 1.5], [1.5, 9.5], [11.5, 9.5]];
/** The character stands on the board at this size: smaller than in the arena so that it fits in the border row. */
const RIDER_SCALE = CHAR_SCALE * 0.72;
/** Where the character's feet and the held bomb sit, in pixels from the middle of the ship. */
const BOARD_TOP = 7;
const HELD_BOMB = { x: 15, y: -3 };
/** The top border row has no room above it: the rider is lowered there so the head stays on screen. */
const TOP_ROW_SHIFT = 12;

interface ShipView {
  container: Phaser.GameObjects.Container;
  /** Board, rider and held bomb: they hover, lean and recoil together. */
  art: Phaser.GameObjects.Container;
  held: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  teamRing: Phaser.GameObjects.Ellipse | null;
  marker: Phaser.GameObjects.Triangle | null;
  /** Time of the last throw, for the little recoil. */
  kick: number;
  phase: number;
}
interface LobView { image: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Ellipse; born: number; bounced: boolean }
interface PlayerView {
  container: Phaser.GameObjects.Container;
  face: Phaser.GameObjects.Image;
  hat: Phaser.GameObjects.Image | null;
  parts: Phaser.GameObjects.Image[];
  /** Per-layer share of the walk bob: feet stay planted, the head bounces the most. */
  bob: Map<Phaser.GameObjects.Image, number>;
  eyes: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  ring: Phaser.GameObjects.Ellipse | null;
  marker: Phaser.GameObjects.Triangle | null;
  last: { x: number; y: number };
  walk: number;
  phase: number;
  infected: boolean;
  nextSpore: number;
}
interface BombView { image: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Ellipse; born: number; nextSpark: number }
interface FlameView { image: Phaser.GameObjects.Image; born: number; seed: number }
interface PowerUpView { image: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Ellipse; seed: number; born: number }
interface PreviewEntry { id: string; x: number; y: number; facing: PublicPlayerState['facing']; slot: number; team: number | null; virus: boolean }

const rand =(min: number, max: number): number => min + Math.random() * (max - min);
const centerOf = (cell: GridPosition): { x: number; y: number } => ({ x: (cell.x + 0.5) * TILE, y: (cell.y + 0.5) * TILE });
const keyOf = (cell: GridPosition): string => `${cell.x}:${cell.y}`;

/** Purely presentational board. Every effect is driven by public snapshots and events. */
export class ArenaScene extends Phaser.Scene {
  readonly snapshots = new SnapshotBuffer();
  selfId: string | null = null;
  private slotIds: string[] = [];
  private teams: (number | null)[] = [];
  private appearances: Appearance[] = [];
  private theme: MapLayoutId = 'classic';
  private bus: GameEventBus | null = null;
  private unsubscribe: (() => void) | null = null;
  private particles!: Particles;
  private zone!: Phaser.GameObjects.Graphics;
  private floor: Phaser.GameObjects.Image[][] = [];
  private objects: Phaser.GameObjects.Image[][] = [];
  private objectKinds: TileKind[][] = [];
  private warnings: Phaser.GameObjects.Image[] = [];
  private readonly powerUps = new Map<string, PowerUpView>();
  private readonly flames = new Map<string, FlameView>();
  private readonly bombs = new Map<string, BombView>();
  private readonly players = new Map<string, PlayerView>();
  private readonly ships = new Map<string, ShipView>();
  private readonly lobs = new Map<string, LobView>();
  private readonly knownBombs = new Map<string, PublicBombState>();
  private readonly lastPositions = new Map<string, { x: number; y: number }>();
  private readonly reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

  constructor() { super('arena'); }

  setPlayers(ids: string[], selfId: string | null, appearances: Appearance[] = this.appearances, teams: (number | null)[] = this.teams): void {
    this.slotIds = ids; this.selfId = selfId; this.appearances = appearances; this.teams = teams;
  }
  setEvents(bus: GameEventBus): void { this.bus = bus; }
  setMapLayout(layout: MapLayoutId): void { this.theme = layout; }
  private tileKey(name: (typeof THEMED)[number]): string { return assetPath.tile(this.theme, name); }
  accept(snapshot: PublicGameSnapshot): void {
    this.snapshots.push(snapshot, performance.now());
    for (const bomb of snapshot.bombs) this.knownBombs.set(bomb.id, bomb);
    while (this.knownBombs.size > 64) this.knownBombs.delete(this.knownBombs.keys().next().value!);
  }

  preload(): void {
    const sized = (path: string, width: number, height: number): void => { this.load.svg(path, assetUrl(path), { width, height }); };
    for (const path of SHARED_TILES) sized(path, 96, 96);
    for (const name of THEMED) sized(this.tileKey(name), 96, 96);
    for (const path of FX_ASSETS) this.load.svg(path, assetUrl(path), { scale: 2 });
    for (let mask = 0; mask < 16; mask++) for (let frame = 0; frame < FLAME_FRAMES; frame++) sized(assetPath.flame(mask, frame), 96, 96);
    for (const appearance of this.loadedAppearances()) {
      for (const { path } of characterParts(appearance)) if (!this.textures.exists(path)) sized(path, 192, 216);
      for (let frame = 0; frame < 3; frame++) if (!this.textures.exists(assetPath.bomb(appearance, frame))) sized(assetPath.bomb(appearance, frame), 128, 128);
      if (!this.textures.exists(assetPath.board(appearance.color))) sized(assetPath.board(appearance.color), 96, 96);
    }
  }

  create(): void {
    // The canvas is larger than the board (see GameCanvas): zooming in keeps the art sharp on big screens.
    this.cameras.main.setZoom(this.scale.width / (13 * TILE)).centerOn(13 * TILE / 2, 11 * TILE / 2);
    this.zone = this.add.graphics().setDepth(3.5);
    this.particles = new Particles(this);
    this.unsubscribe = this.bus?.subscribe(event => this.onGameEvent(event)) ?? null;
    this.events.once('shutdown', () => this.release());
    this.events.once('destroy', () => this.release());
  }

  /** Stops listening to the shared bus; called on shutdown, destroy and when React unmounts the canvas. */
  release(): void {
    this.unsubscribe?.(); this.unsubscribe = null;
    this.particles?.clear();
  }

  override update(time: number, delta: number): void {
    if (!this.zone) return;
    const snapshot = this.snapshots.current();
    this.buildBoard(snapshot?.map.width ?? 13, snapshot?.map.height ?? 11);
    this.syncTiles(snapshot);
    this.syncWarnings(snapshot, time);
    this.syncPowerUps(snapshot, time);
    this.syncFlames(snapshot, time);
    this.syncBombs(snapshot, time);
    this.syncLobs(snapshot, time);
    this.syncPlayers(snapshot, time);
    this.syncShips(snapshot, time);
    this.particles.update(Math.min(delta, 50));
  }

  /* -------------------------------------------------------------- board */
  private loadedAppearances(): Appearance[] {
    return this.slotIds.map((id, index) => id ? (this.appearances[index] ?? defaultAppearance(index)) : null).filter((value): value is Appearance => value !== null);
  }

  private appearanceFor(playerId: string, fallbackIndex: number): Appearance {
    const slot = this.slotIds.indexOf(playerId);
    return this.appearances[slot < 0 ? fallbackIndex : slot] ?? defaultAppearance(slot < 0 ? fallbackIndex : slot);
  }

  private buildBoard(width: number, height: number): void {
    if (this.floor.length === height && this.floor[0]?.length === width) return;
    for (const row of [...this.floor, ...this.objects]) for (const image of row) image.destroy();
    this.floor = []; this.objects = []; this.objectKinds = [];
    for (let y = 0; y < height; y++) {
      this.floor.push([]); this.objects.push([]); this.objectKinds.push([]);
      for (let x = 0; x < width; x++) {
        this.floor[y]!.push(this.add.image((x + 0.5) * TILE, (y + 0.5) * TILE, this.tileKey(`floor-${(x + y) % 2}` as 'floor-0' | 'floor-1')).setScale(TILE_SCALE).setDepth(0));
        this.objects[y]!.push(this.add.image((x + 0.5) * TILE, (y + 0.5) * TILE, this.tileKey('wall')).setScale(TILE_SCALE).setDepth(2).setVisible(false));
        this.objectKinds[y]!.push('floor');
      }
    }
  }

  private previewTile(x: number, y: number): TileKind {
    if (x === 0 || x === 12 || y === 0 || y === 10 || (x % 2 === 0 && y % 2 === 0)) return 'wall';
    if ((x <= 2 || x >= 10) && (y <= 2 || y >= 8)) return 'floor';
    return (x * 7 + y * 11) % 5 < 3 ? 'crate' : 'floor';
  }

  private syncTiles(snapshot: PublicGameSnapshot | null): void {
    for (let y = 0; y < this.objects.length; y++) for (let x = 0; x < this.objects[y]!.length; x++) {
      const kind = snapshot?.map.tiles[y]?.[x] ?? this.previewTile(x, y);
      if (this.objectKinds[y]![x] === kind) continue;
      this.objectKinds[y]![x] = kind;
      const image = this.objects[y]![x]!;
      if (kind === 'floor') image.setVisible(false);
      else image.setTexture(this.tileKey(kind === 'wall' ? 'wall' : 'crate')).setVisible(true);
    }
  }

  private syncWarnings(snapshot: PublicGameSnapshot | null, time: number): void {
    const cells = snapshot?.suddenDeath.warnedCells ?? [];
    while (this.warnings.length < cells.length) this.warnings.push(this.add.image(0, 0, 'tiles/hazard.svg').setScale(TILE_SCALE).setDepth(1));
    this.warnings.forEach((image, index) => {
      const cell = cells[index];
      image.setVisible(Boolean(cell));
      if (cell) image.setPosition(centerOf(cell).x, centerOf(cell).y).setAlpha(0.65 + Math.sin(time / 90) * 0.3);
    });
  }

  private syncPowerUps(snapshot: PublicGameSnapshot | null, time: number): void {
    const wanted = new Map((snapshot?.powerUps ?? []).map(powerUp => [keyOf(powerUp.cell), powerUp] as const));
    for (const [key, view] of this.powerUps) if (!wanted.has(key)) { view.image.destroy(); view.shadow.destroy(); this.powerUps.delete(key); }
    for (const [key, powerUp] of wanted) {
      let view = this.powerUps.get(key);
      if (!view) {
        const { x, y } = centerOf(powerUp.cell);
        view = {
          shadow: this.add.ellipse(x, y + 18, 28, 8, INK, SHADOW_ALPHA).setDepth(2.8),
          image: this.add.image(x, y, assetPath.powerUp(powerUp.kind)).setScale(TILE_SCALE * 0.85).setDepth(3), seed: Math.random() * 6, born: time,
        };
        this.powerUps.set(key, view);
      }
      const bob = Math.sin(time / 260 + view.seed) * 2.5;
      const age = Math.min(1, (time - view.born) / 260);
      const pop = age < 1 ? 1 + Math.sin(age * Math.PI) * 0.25 - (1 - age) * 0.9 : 1; // items dropped by a dead player pop out
      view.image.setScale(TILE_SCALE * 0.85 * pop);
      view.image.y = centerOf(powerUp.cell).y + bob;
      view.shadow.setScale(1 - bob * 0.04);
    }
  }

  /* -------------------------------------------------------------- flames */
  private syncFlames(snapshot: PublicGameSnapshot | null, time: number): void {
    const cells = new Set((snapshot?.flames ?? []).map(flame => keyOf(flame.cell)));
    for (const [key, view] of this.flames) if (!cells.has(key)) { view.image.destroy(); this.flames.delete(key); }
    for (const flame of snapshot?.flames ?? []) {
      const key = keyOf(flame.cell);
      const has = (dx: number, dy: number): boolean => cells.has(keyOf({ x: flame.cell.x + dx, y: flame.cell.y + dy }));
      const mask = (has(0, -1) ? FLAME_MASK.up : 0) | (has(1, 0) ? FLAME_MASK.right : 0) | (has(0, 1) ? FLAME_MASK.down : 0) | (has(-1, 0) ? FLAME_MASK.left : 0);
      let view = this.flames.get(key);
      if (!view) {
        const { x, y } = centerOf(flame.cell);
        view = { image: this.add.image(x, y, assetPath.flame(mask, 0)).setScale(TILE_SCALE * 0.5).setDepth(4), born: time, seed: Math.floor(Math.random() * 3) };
        this.flames.set(key, view);
      }
      const frame = (Math.floor(time / 85) + view.seed) % FLAME_FRAMES;
      view.image.setTexture(assetPath.flame(mask, frame));
      const remaining = flame.expiresAtTick - snapshot!.tick;
      const grow = Math.min(1, (time - view.born) / 110);
      const fade = Math.min(1, Math.max(0, remaining / 5));
      view.image.setScale(TILE_SCALE * (0.5 + 0.55 * grow) * (0.85 + 0.15 * fade)).setAlpha(0.55 + 0.45 * fade);
    }
  }

  /* -------------------------------------------------------------- bombs */
  private syncBombs(snapshot: PublicGameSnapshot | null, time: number): void {
    this.zone.clear();
    const live = new Set((snapshot?.bombs ?? []).map(bomb => bomb.id));
    for (const [id, view] of this.bombs) if (!live.has(id)) { view.image.destroy(); view.shadow.destroy(); this.bombs.delete(id); }
    for (const bomb of snapshot?.bombs ?? []) {
      const { x, y } = centerOf(bomb.cell);
      const owner = this.appearanceFor(bomb.ownerId, 0);
      let view = this.bombs.get(bomb.id);
      if (!view) {
        view = {
          shadow: this.add.ellipse(x, y + 14, 34, 12, INK, SHADOW_ALPHA).setDepth(4.8),
          image: this.add.image(x, y, assetPath.bomb(owner, 0)).setOrigin(0.5, 0.594).setScale(BOMB_SCALE * 0.3).setDepth(5),
          born: time, nextSpark: time,
        };
        this.bombs.set(bomb.id, view);
        this.dust(x, y + 12, 3);
      }
      const total = Math.max(1, bomb.explodeAtTick - bomb.placedAtTick);
      const remaining = Math.max(0, bomb.explodeAtTick - snapshot!.tick);
      const progress = 1 - Math.min(1, remaining / total);
      const frame = Math.floor(time / 110) % 3;
      if (this.textures.exists(assetPath.bomb(owner, frame))) view.image.setTexture(assetPath.bomb(owner, frame));
      const age = Math.min(1, (time - view.born) / 220);
      const pop = age < 1 ? 1 + Math.sin(age * Math.PI) * 0.18 - (1 - age) * 0.7 : 1; // pop-in with overshoot
      const beat = Math.sin(time * (0.008 + progress * 0.03));
      const urgent = remaining <= 15;
      const scale = BOMB_SCALE * pop * (1 + beat * (0.04 + progress * 0.07) + (urgent ? 0.08 : 0));
      view.image.setScale(scale * (1 + beat * 0.03), scale * (1 - beat * 0.05)).setPosition(x, y - Math.abs(beat) * progress * 2);
      if (urgent && Math.floor(time / 80) % 2 === 0) view.image.setTint(VERMILION).setTintMode(Phaser.TintModes.FILL);
      else view.image.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
      view.shadow.setScale(1 - Math.abs(beat) * 0.05).setAlpha(SHADOW_ALPHA + progress * 0.1);
      if (time >= view.nextSpark && !this.reducedMotion) {
        view.nextSpark = time + 55 - progress * 25;
        this.particles.spawn({ key: 'fx/spark.svg', x: x + 11, y: y - 24, vx: rand(-30, 30), vy: rand(-70, -25), gravity: 160, life: rand(220, 380), scaleFrom: 0.4, scaleTo: 0.12, tint: MUSTARD, depth: 5.5 });
      }
      // Warning zone: calm for others' bombs, stronger on your own, intensifying as the fuse runs out.
      const mine = bomb.ownerId === this.selfId;
      const alpha = (mine ? 0.12 : 0.08) + progress * (mine ? 0.26 : 0.2) + (urgent ? Math.max(0, beat) * 0.12 : 0);
      for (const { cell } of blastPreview(snapshot!.map.tiles, bomb.cell, bomb.blastRange)) this.dangerCell(cell, alpha, urgent ? VERMILION : MUSTARD);
    }
  }

  /** A cell about to burn: a flat tint and a printed hatching, which still reads where a color alone would not. */
  private dangerCell(cell: GridPosition, alpha: number, color: number): void {
    const left = cell.x * TILE, top = cell.y * TILE;
    this.zone.fillStyle(color, alpha * 1.4).fillRect(left + 1, top + 1, TILE - 2, TILE - 2);
    this.zone.lineStyle(2, VERMILION, Math.min(0.85, alpha * 2.4));
    for (const step of [12, 24, 36]) this.zone.lineBetween(left + step, top + 2, left + 2, top + step).lineBetween(left + TILE - 2, top + TILE - step, left + TILE - step, top + TILE - 2);
    this.zone.lineBetween(left + TILE - 2, top + 2, left + 2, top + TILE - 2);
  }

  /* -------------------------------------------------------------- bombs in the air */
  /** A ghost's lob: the bomb climbs and falls along an arc while its landing cell is marked and its blast shown. */
  private syncLobs(snapshot: PublicGameSnapshot | null, time: number): void {
    const lobs = snapshot?.lobs ?? [];
    const live = new Set(lobs.map(lob => lob.id));
    for (const [id, view] of this.lobs) if (!live.has(id)) { view.image.destroy(); view.shadow.destroy(); this.lobs.delete(id); }
    for (const lob of lobs) {
      const from = centerOf(lob.from), to = centerOf(lob.target);
      const owner = this.appearanceFor(lob.ownerId, 0);
      let view = this.lobs.get(lob.id);
      if (!view) {
        view = {
          shadow: this.add.ellipse(from.x, from.y + 14, 30, 11, INK, SHADOW_ALPHA).setDepth(4.8),
          image: this.add.image(from.x, from.y, assetPath.bomb(owner, 0)).setOrigin(0.5, 0.594).setScale(BOMB_SCALE * 0.5).setDepth(9),
          born: time, bounced: false,
        };
        this.lobs.set(lob.id, view);
      }
      const flightMs = Math.max(1, (lob.landAtTick - lob.launchedAtTick) * 1000 / 30);
      const progress = Math.min(1, (time - view.born) / flightMs);
      const hit = centerOf(lob.aimed);
      const bounces = lob.aimed.x !== lob.target.x || lob.aimed.y !== lob.target.y;
      // A bomb that meets an obstacle flies to it first (60 % of the flight), then rebounds back onto the cell it lands on.
      const split = 0.6;
      const outbound = !bounces || progress < split;
      const leg = bounces ? (outbound ? progress / split : (progress - split) / (1 - split)) : progress;
      const start = outbound ? from : hit, end = bounces ? (outbound ? hit : to) : to;
      const lift = Math.sin(leg * Math.PI) * (bounces ? (outbound ? 1 : 0.4) : 1);
      const x = start.x + (end.x - start.x) * leg, y = start.y + (end.y - start.y) * leg;
      if (bounces && !outbound && !view.bounced) { view.bounced = true; this.dust(hit.x, hit.y, 4); this.shake(70, 0.002); }
      const frame = Math.floor(time / 110) % 3;
      if (this.textures.exists(assetPath.bomb(owner, frame))) view.image.setTexture(assetPath.bomb(owner, frame));
      view.image.setPosition(x, y - lift * LOB_HEIGHT).setScale(BOMB_SCALE * (0.55 + lift * 0.5)).setRotation(progress * Math.PI * 3);
      view.shadow.setPosition(x, y + 14).setScale(1 - lift * 0.35).setAlpha(0.14 + progress * 0.14);
      // Landing cell and the blast it will make, so nobody is surprised by a bomb that drops from the sky.
      const mine = lob.ownerId === this.selfId;
      const pulse = 0.5 + 0.5 * Math.sin(time / 90);
      const alpha = (mine ? 0.12 : 0.08) + progress * 0.12;
      for (const { cell } of blastPreview(snapshot!.map.tiles, lob.target, lob.blastRange)) this.dangerCell(cell, alpha, MUSTARD);
      if (bounces) {
        const reach = TILE * 0.14;
        this.zone.lineStyle(4, INK, 0.85).lineBetween(hit.x - reach, hit.y - reach, hit.x + reach, hit.y + reach).lineBetween(hit.x - reach, hit.y + reach, hit.x + reach, hit.y - reach);
      }
      this.zone.lineStyle(3, INK, 0.6 + pulse * 0.4).strokeCircle(to.x, to.y, TILE * 0.34 + pulse * 3);
      this.zone.fillStyle(VERMILION, 0.45 + progress * 0.4).fillCircle(to.x, to.y, TILE * 0.2);
    }
  }

  /* -------------------------------------------------------------- ships */
  private syncShips(snapshot: PublicGameSnapshot | null, time: number): void {
    const flying = (snapshot?.players ?? []).filter(player => !player.alive && player.ghost);
    const live = new Set(flying.map(player => player.id));
    for (const [id, view] of this.ships) if (!live.has(id)) { view.container.destroy(); this.ships.delete(id); }
    flying.forEach((player, index) => {
      const slot = this.slotIds.indexOf(player.id);
      const appearance = this.appearanceFor(player.id, slot < 0 ? index : slot);
      let view = this.ships.get(player.id);
      if (!view) { view = this.createShip(player, appearance); this.ships.set(player.id, view); }
      const position = this.snapshots.position(player.id, performance.now()) ?? player.position;
      const armed = player.ghost!.hasBomb;
      const hover = Math.sin(time / 300 + view.phase) * 2.2;
      const kick = Math.max(0, 1 - (time - view.kick) / 220);
      const lean = player.facing === 'left' || player.facing === 'up' ? -0.1 : 0.1;
      // On the top row the rider is lowered so that the head is not cut off by the edge of the screen.
      const base = TOP_ROW_SHIFT * Math.max(0, 1 - Math.max(0, position.y / 1000 - 0.5));
      view.container.setPosition(position.x / 1000 * TILE, position.y / 1000 * TILE).setDepth(8);
      view.art.setY(base + hover + kick * 4).setRotation(lean * (0.4 + Math.sin(time / 500 + view.phase) * 0.2)).setScale(1 + kick * 0.1, 1 - kick * 0.08);
      // The bomb is in the rider's hand while it can be thrown, and gone from it once it has been.
      view.held.setVisible(armed);
      if (armed) {
        const frame = Math.floor(time / 110) % 3;
        if (this.textures.exists(assetPath.bomb(appearance, frame))) view.held.setTexture(assetPath.bomb(appearance, frame));
        view.held.setY(HELD_BOMB.y + Math.sin(time / 180 + view.phase) * 1.2);
      }
      view.shadow.setY(25 + base).setScale(1 - hover * 0.01);
      view.teamRing?.setY(23 + base);
      view.marker?.setY(-30 + base * 0.3 + hover);
      if (player.id === this.selfId) this.aim(snapshot!, player, time);
    });
  }

  /**
   * Where the local ship's bomb would come down. Purely a visual aid computed from public data (the server is
   * the judge): a reticle on the landing cell, and a cross on the aimed cell when the bomb would bounce off it.
   */
  private aim(snapshot: PublicGameSnapshot, player: PublicPlayerState, time: number): void {
    const { width, height } = snapshot.map;
    const from = worldToCell(player.position);
    const aimed = throwTarget(from, width, height, snapshot.rules.ghost.throwDistance);
    if (!aimed) return;
    const blocked = new Set([...snapshot.bombs.map(bomb => keyOf(bomb.cell)), ...snapshot.lobs.map(lob => keyOf(lob.target))]);
    const landing = lobLanding(snapshot.map.tiles, blocked, from, aimed);
    const ready = player.ghost?.hasBomb === true;
    const alpha = (ready ? 0.85 : 0.3) * (0.7 + 0.3 * Math.sin(time / 160));
    if (!landing || keyOf(landing) !== keyOf(aimed)) {
      const { x, y } = centerOf(aimed), reach = TILE * 0.14;
      this.zone.lineStyle(4, VERMILION, alpha).lineBetween(x - reach, y - reach, x + reach, y + reach).lineBetween(x - reach, y + reach, x + reach, y - reach);
    }
    if (!landing) return;
    const { x, y } = centerOf(landing);
    this.zone.lineStyle(3, INK, alpha).strokeCircle(x, y, TILE * 0.3);
    this.zone.lineStyle(2.5, INK, alpha).lineBetween(x - TILE * 0.38, y, x - TILE * 0.18, y).lineBetween(x + TILE * 0.18, y, x + TILE * 0.38, y)
      .lineBetween(x, y - TILE * 0.38, x, y - TILE * 0.18).lineBetween(x, y + TILE * 0.18, x, y + TILE * 0.38);
  }

  /** The eliminated player rides a hoverboard in their team color: the same character, standing on it, bomb in hand. */
  private createShip(player: PublicPlayerState, appearance: Appearance): ShipView {
    const palette = COLOR_PALETTES[appearance.color]!;
    const shadow = this.add.ellipse(0, 25, 38, 9, INK, SHADOW_ALPHA);
    const boardArt = assetPath.board(appearance.color);
    const board = this.add.image(0, 0, this.textures.exists(boardArt) ? boardArt : 'fx/puff.svg').setScale(SHIP_SCALE);
    const rider = characterParts(appearance).filter(part => this.textures.exists(part.path))
      .map(part => this.add.image(0, BOARD_TOP, part.path).setOrigin(0.5, 0.97).setScale(RIDER_SCALE));
    const held = this.add.image(HELD_BOMB.x, HELD_BOMB.y, assetPath.bomb(appearance, 0)).setOrigin(0.5, 0.594).setScale(BOMB_SCALE * 0.42);
    const art = this.add.container(0, 0, [board, ...rider, held]);
    const teamRing = player.team !== null ? this.add.ellipse(0, 23, 52, 15).setStrokeStyle(3, TEAM_COLORS[player.team] ?? 0xffffff, 0.9) : null;
    const marker = player.id === this.selfId ? this.add.triangle(0, -30, 0, 0, 12, 0, 6, 9, Number.parseInt(palette.main.slice(1), 16)).setStrokeStyle(2, INK) : null;
    const container = this.add.container(0, 0, [shadow, ...(teamRing ? [teamRing] : []), art, ...(marker ? [marker] : [])]).setDepth(8);
    return { container, art, held, shadow, teamRing, marker, kick: -1000, phase: Math.random() * 6 };
  }

  /* -------------------------------------------------------------- players */
  private entries(snapshot: PublicGameSnapshot | null): PreviewEntry[] {
    if (!snapshot) {
      const seated = this.slotIds.flatMap((id, slot) => id ? [{ id, slot }] : []);
      const order = this.teams.some(team => team !== null)
        ? [...seated].sort((a, b) => (this.teams[a.slot] ?? 0) - (this.teams[b.slot] ?? 0) || a.slot - b.slot) : seated;
      return seated.map(({ id, slot }) => {
        const [x, y] = SPAWNS[order.findIndex(entry => entry.id === id)]!;
        return { id, x: x * TILE, y: y * TILE, facing: 'down' as const, slot, team: this.teams[slot] ?? null, virus: false };
      });
    }
    const result: PreviewEntry[] = [];
    snapshot.players.forEach((player, index) => {
      if (!player.alive) return;
      const position = this.snapshots.position(player.id, performance.now()) ?? player.position;
      const slot = this.slotIds.indexOf(player.id);
      result.push({ id: player.id, x: position.x / 1000 * TILE, y: position.y / 1000 * TILE, facing: player.facing, slot: slot < 0 ? index : slot, team: player.team, virus: player.virus });
    });
    return result;
  }

  private createPlayer(entry: PreviewEntry): PlayerView {
    const appearance = this.appearanceFor(entry.id, entry.slot);
    const palette = COLOR_PALETTES[appearance.color]!;
    const layers = characterParts(appearance);
    const make = (path: string): Phaser.GameObjects.Image => this.add.image(0, 17, this.textures.exists(path) ? path : 'fx/puff.svg').setOrigin(0.5, 0.97).setScale(CHAR_SCALE);
    const parts = layers.map(layer => make(layer.path));
    const imageOf = (role: string): Phaser.GameObjects.Image | null => parts[layers.findIndex(layer => layer.role === role)] ?? null;
    const face = imageOf('face')!;
    const eyes = imageOf('eyes')!;
    const hat = imageOf('hat');
    const bob = new Map<Phaser.GameObjects.Image, number>(layers.map((layer, index) => [parts[index]!, BOB_FACTOR[layer.role as LayerRole]] as const));
    const shadow = this.add.ellipse(0, 16, 30, 11, INK, SHADOW_ALPHA);
    const self = entry.id === this.selfId;
    const ring = self ? this.add.ellipse(0, 16, 40, 17).setStrokeStyle(2, Number.parseInt(palette.main.slice(1), 16), 0.85) : null;
    const marker = self ? this.add.triangle(0, -45, 0, 0, 12, 0, 6, 9, Number.parseInt(palette.main.slice(1), 16)).setStrokeStyle(2, INK) : null;
    const teamMark = entry.team !== null ? this.add.ellipse(0, 16, 46, 20).setStrokeStyle(3.5, TEAM_COLORS[entry.team] ?? 0xffffff, 0.95) : null;
    const container = this.add.container(entry.x, entry.y, [shadow, ...(teamMark ? [teamMark] : []), ...(ring ? [ring] : []), ...parts, ...(marker ? [marker] : [])]).setDepth(6);
    return { container, face, eyes, hat, parts, bob, shadow, ring, marker, last: { x: entry.x, y: entry.y }, walk: 0, phase: Math.random() * 6, infected: false, nextSpore: 0 };
  }

  private syncPlayers(snapshot: PublicGameSnapshot | null, time: number): void {
    const entries = this.entries(snapshot);
    const alive = new Set(entries.map(entry => entry.id));
    for (const [id, view] of this.players) if (!alive.has(id)) { view.container.destroy(); this.players.delete(id); }
    for (const entry of entries) {
      let view = this.players.get(entry.id);
      if (!view) { view = this.createPlayer(entry); this.players.set(entry.id, view); }
      const moved = Math.hypot(entry.x - view.last.x, entry.y - view.last.y);
      view.walk += ((moved > 0.15 ? 1 : 0) - view.walk) * 0.25;
      view.last = { x: entry.x, y: entry.y };
      this.lastPositions.set(entry.id, { x: entry.x, y: entry.y });
      const step = Math.sin(time / 85 + view.phase);
      const bob = Math.abs(step) * 3.2 * view.walk;
      const breathe = Math.sin(time / 420 + view.phase) * 0.012 * (1 - view.walk);
      view.container.setPosition(entry.x, entry.y).setDepth(6 + entry.y / 1000);
      view.container.setRotation(step * 0.07 * view.walk);
      const parts = view.parts;
      parts.forEach(part => part.setY(17 - bob * (view.bob.get(part) ?? 1)).setScale(CHAR_SCALE * (1 + breathe), CHAR_SCALE * (1 - breathe)));
      const turn = entry.facing === 'left' ? -3 : entry.facing === 'right' ? 3 : 0;
      view.face.setVisible(entry.facing !== 'up').setX(turn);
      view.eyes.setVisible(entry.facing !== 'up').setX(turn);
      view.hat?.setX(entry.facing === 'left' ? -1 : entry.facing === 'right' ? 1 : 0);
      view.shadow.setScale(1 - bob * 0.04);
      if (entry.virus !== view.infected) {
        view.infected = entry.virus;
        for (const part of view.parts) { if (entry.virus) part.setTint(VIRUS_TINT); else part.clearTint(); }
      }
      if (view.infected && !this.reducedMotion && time >= view.nextSpore) {
        view.nextSpore = time + rand(130, 220);
        this.particles.spawn({ key: 'fx/puff.svg', x: entry.x + rand(-12, 12), y: entry.y + rand(-22, 8), vx: rand(-14, 14), vy: rand(-34, -14), life: rand(520, 800), scaleFrom: 0.1, scaleTo: 0.24, alphaFrom: 0.8, tint: VIRUS_TINT, depth: 9 });
      }
      view.ring?.setAlpha(0.55 + Math.sin(time / 220) * 0.25);
      view.marker?.setY(-46 + Math.sin(time / 240) * 2.5);
    }
  }

  /* -------------------------------------------------------------- effects */
  private onGameEvent(event: GameEvent): void {
    switch (event.type) {
      case 'bomb:exploded': {
        const bomb = this.knownBombs.get(event.bombId);
        if (bomb) this.explode(bomb);
        break;
      }
      case 'crate:destroyed': this.crateBurst(event.cell); break;
      case 'powerup:collected': {
        const at = this.lastPositions.get(event.playerId);
        if (at) this.sparkles(at.x, at.y - 10, event.kind === 'virus' ? VIRUS_TINT : MUSTARD);
        break;
      }
      case 'powerup:dropped': {
        const { x, y } = centerOf(event.cell);
        this.sparkles(x, y, MUSTARD);
        break;
      }
      case 'virus:transmitted': {
        for (const id of [event.fromId, event.toId]) {
          const at = this.lastPositions.get(id);
          if (at) this.spores(at.x, at.y - 8, id === event.toId ? 12 : 6);
        }
        break;
      }
      case 'ghost:thrown': {
        const { x, y } = centerOf(event.from);
        this.dust(x, y, 4);
        const ship = this.ships.get(event.playerId);
        if (ship) ship.kick = this.time.now;
        break;
      }
      case 'player:eliminated': {
        const at = this.lastPositions.get(event.playerId);
        if (at) this.defeat(at.x, at.y);
        break;
      }
      case 'sudden-death:crushed': {
        const { x, y } = centerOf(event.cell);
        this.shake(120, 0.004); this.dust(x, y, 6);
        break;
      }
      default: break;
    }
  }

  private shake(duration: number, intensity: number): void {
    // Shake intensities are expressed for a board at scale 1; the camera multiplies them by its zoom.
    if (!this.reducedMotion) this.cameras.main.shake(duration, intensity / this.cameras.main.zoom);
  }

  private dust(x: number, y: number, count: number): void {
    for (let index = 0; index < count; index++) {
      this.particles.spawn({ key: 'fx/puff.svg', x: x + rand(-8, 8), y: y + rand(-3, 3), vx: rand(-22, 22), vy: rand(-18, -4), life: rand(260, 420), scaleFrom: 0.12, scaleTo: 0.3, alphaFrom: 0.7, depth: 5.2 });
    }
  }

  private explode(bomb: PublicBombState): void {
    const snapshot = this.snapshots.current();
    const tiles = snapshot?.map.tiles ?? [];
    const center = centerOf(bomb.cell);
    this.shake(150 + bomb.blastRange * 30, 0.004 + bomb.blastRange * 0.0014);
    this.particles.spawn({ key: 'fx/shockwave.svg', x: center.x, y: center.y, life: 300, scaleFrom: 0.1, scaleTo: (bomb.blastRange * 2 + 1) * TILE / RING_PX, alphaFrom: 0.5, depth: 7 });
    this.particles.spawn({ key: 'fx/puff.svg', x: center.x, y: center.y, life: 170, scaleFrom: 0.35, scaleTo: 0.95, alphaFrom: 1, tint: MUSTARD, depth: 7 });
    for (const { cell, distance } of blastPreview(tiles, bomb.cell, bomb.blastRange)) {
      const spot = centerOf(cell);
      this.time.delayedCall(distance * 38, () => {
        if (!this.particles) return;
        for (let index = 0; index < (distance === 0 ? 8 : 2); index++) {
          const angle = rand(0, Math.PI * 2), speed = rand(60, 210);
          this.particles.spawn({ key: 'fx/spark.svg', x: spot.x, y: spot.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 40, gravity: 260, life: rand(260, 520), scaleFrom: rand(0.35, 0.65), scaleTo: 0.1, tint: index % 2 ? MUSTARD : VERMILION, spin: rand(-8, 8) });
        }
      });
      // The smoke rises as the flames die out: while they burn, nothing may hide where it is dangerous.
      this.time.delayedCall(distance * 38 + 400, () => {
        if (this.particles) this.particles.spawn({ key: 'fx/smoke.svg', x: spot.x + rand(-8, 8), y: spot.y + rand(-8, 8), vx: rand(-10, 10), vy: rand(-26, -10), life: rand(420, 640), scaleFrom: 0.16, scaleTo: 0.42, alphaFrom: 0.34, depth: 7.5 });
      });
    }
  }

  private crateBurst(cell: GridPosition): void {
    const { x, y } = centerOf(cell);
    for (let index = 0; index < 6; index++) {
      this.particles.spawn({ key: `fx/debris-${index % 3}.svg`, x, y, vx: rand(-130, 130), vy: rand(-190, -50), gravity: 520, life: rand(380, 620), scaleFrom: rand(0.4, 0.7), scaleTo: 0.35, alphaFrom: 1, alphaTo: 0.1, spin: rand(-12, 12), depth: 7.2 });
    }
    this.dust(x, y, 3);
  }

  private spores(x: number, y: number, count: number): void {
    for (let index = 0; index < count; index++) {
      const angle = rand(0, Math.PI * 2), speed = rand(30, 90);
      this.particles.spawn({ key: 'fx/puff.svg', x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 20, life: rand(420, 760), scaleFrom: 0.12, scaleTo: 0.3, alphaFrom: 0.85, tint: VIRUS_TINT, depth: 9 });
    }
  }

  private sparkles(x: number, y: number, tint = MUSTARD): void {
    for (let index = 0; index < 9; index++) {
      const angle = (index / 9) * Math.PI * 2;
      this.particles.spawn({ key: 'fx/sparkle.svg', x, y, vx: Math.cos(angle) * 70, vy: Math.sin(angle) * 70 - 20, life: 480, scaleFrom: 0.42, scaleTo: 0, tint, spin: 3, depth: 9 });
    }
    this.particles.spawn({ key: 'fx/shockwave.svg', x, y: y + 6, life: 360, scaleFrom: 0.05, scaleTo: 0.3, alphaFrom: 0.8, depth: 9 });
  }

  private defeat(x: number, y: number): void {
    this.particles.spawn({ key: 'fx/ghost.svg', x, y: y - 8, vy: -42, life: 1300, scaleFrom: 0.6, scaleTo: 0.8, alphaFrom: 0.9, depth: 9 });
    this.dust(x, y + 6, 5);
    this.shake(110, 0.003);
  }
}
