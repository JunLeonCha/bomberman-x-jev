import { randomInt, randomUUID } from 'node:crypto';
import { MAP_LAYOUT_IDS, isMapLayoutId, type MapLayoutId } from '@bomberman/game-core';
import { COLOR_PALETTES, DEFAULT_MAP_CHOICE, type MapChoice, defaultAppearance, isAppearance, type Appearance, type BotKind, type PublicRoomSlot, type RoomMode, type RoomPublicState, type RoomStatus, type TeamPreset } from '@bomberman/protocol';
import type { Session } from '../sessions/session-manager';

/** Seats do not store their team: it is a property of the seat, kept in `Room.teams`, and added when published. */
type HumanSlot = Omit<Extract<PublicRoomSlot, { kind: 'human' }>, 'team'> & { sessionId: string };
export type RoomSlot = HumanSlot | Omit<Extract<PublicRoomSlot, { kind: 'bot' }>, 'team'> | Extract<PublicRoomSlot, { kind: 'empty' }>;
export interface Room {
  id: string;
  inviteCode: string;
  hostSessionId: string;
  status: RoomStatus;
  slots: RoomSlot[];
  mapLayout: MapChoice;
  /** Resolved when the match is launched, so every client themes the arena the same way. */
  playedLayout: MapLayoutId | null;
  mode: RoomMode;
  friendlyFire: boolean;
  /** Team of each seat. It belongs to the seat, not to who sits there, so it survives a bot being swapped out. */
  teams: (0 | 1)[];
  currentMatchId: string | null;
  countdownEndsAt: number | null;
  lastActivityAt: number;
}

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  constructor(
    readonly availableBotKinds: BotKind[],
    private readonly now: () => number = Date.now,
    private readonly maxRooms = 100,
    /** Seam for tests; production draws a map uniformly with the platform CSPRNG. */
    private readonly pickLayout: () => MapLayoutId = () => MAP_LAYOUT_IDS[randomInt(MAP_LAYOUT_IDS.length)]!,
  ) {}

  create(session: Session): Room {
    if (session.roomId) throw new Error('Quittez votre salon actuel avant d’en créer un autre.');
    if (this.rooms.size >= this.maxRooms) throw new Error('Serveur complet. Réessayez plus tard.');
    let inviteCode: string;
    do { inviteCode = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join(''); }
    while ([...this.rooms.values()].some(room => room.inviteCode === inviteCode));
    const room: Room = {
      id: randomUUID(), inviteCode, hostSessionId: session.id, status: 'waiting',
      slots: [{ kind: 'empty' }, { kind: 'empty' }, { kind: 'empty' }, { kind: 'empty' }],
      mapLayout: DEFAULT_MAP_CHOICE, playedLayout: null, mode: 'free', friendlyFire: true, teams: [0, 0, 1, 1], currentMatchId: null, countdownEndsAt: null, lastActivityAt: this.now(),
    };
    room.slots[0] = this.humanSlot(session, this.freshAppearance(room, 0));
    this.rooms.set(room.id, room);
    session.roomId = room.id;
    return room;
  }

  join(inviteCode: string, session: Session): Room {
    if (session.roomId) throw new Error('Vous participez déjà à un salon.');
    const room = [...this.rooms.values()].find(candidate => candidate.inviteCode === inviteCode);
    if (!room) throw new Error('Code de salon introuvable.');
    if (room.status !== 'waiting') throw new Error('Cette manche est déjà en cours.');
    const index = room.slots.findIndex(slot => slot.kind === 'empty');
    if (index < 0) throw new Error('Ce salon est complet.');
    room.slots[index] = this.humanSlot(session, this.freshAppearance(room, index));
    session.roomId = room.id;
    room.lastActivityAt = this.now();
    return room;
  }

  get(id: string): Room {
    const room = this.rooms.get(id);
    if (!room) throw new Error('Salon inconnu ou expiré.');
    return room;
  }

  forSession(session: Session): Room {
    if (!session.roomId) throw new Error('Vous ne participez à aucun salon.');
    const room = this.get(session.roomId);
    if (!room.slots.some(slot => slot.kind === 'human' && slot.sessionId === session.id)) {
      throw new Error('Cette session ne possède aucun emplacement.');
    }
    return room;
  }

  ready(session: Session, ready: boolean): Room {
    const room = this.forSession(session);
    this.requireWaiting(room);
    const slot = room.slots.find(slot => slot.kind === 'human' && slot.sessionId === session.id) as HumanSlot;
    slot.ready = ready;
    room.lastActivityAt = this.now();
    return room;
  }

  configure(session: Session, slotIndex: number, botKind: BotKind | null): Room {
    const room = this.forSession(session);
    this.requireHost(room, session);
    this.requireWaiting(room);
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > 3) throw new Error('Emplacement invalide.');
    if (room.slots[slotIndex]?.kind === 'human') throw new Error('Un joueur humain possède cet emplacement.');
    if (botKind && !this.availableBotKinds.includes(botKind)) throw new Error('Type de bot indisponible.');
    room.slots[slotIndex] = botKind
      ? { kind: 'bot', playerId: randomUUID(), name: `Bot ${slotIndex + 1}`, botKind, appearance: this.freshAppearance(room, slotIndex) }
      : { kind: 'empty' };
    room.lastActivityAt = this.now();
    return room;
  }

  /** Cosmetics are public, validated server-side, and each color identifies one participant. */
  setAppearance(session: Session, appearance: Appearance): Room {
    const room = this.forSession(session);
    this.requireWaiting(room);
    if (!isAppearance(appearance)) throw new Error('Apparence invalide.');
    const slot = room.slots.find(slot => slot.kind === 'human' && slot.sessionId === session.id) as HumanSlot;
    const taken = room.slots.some(other => other !== slot && other.kind !== 'empty' && other.appearance.color === appearance.color);
    if (taken) throw new Error('Cette couleur est déjà prise par un autre participant.');
    slot.appearance = { ...appearance };
    room.lastActivityAt = this.now();
    return room;
  }

  setMapLayout(session: Session, layout: MapChoice): Room {
    const room = this.forSession(session);
    this.requireHost(room, session);
    this.requireWaiting(room);
    if (layout !== 'random' && !isMapLayoutId(layout)) throw new Error('Carte inconnue.');
    room.mapLayout = layout;
    // Everyone must have seen the final map before accepting to play it.
    this.unready(room);
    return room;
  }

  /** Switches between free-for-all and teams. A preset deals the current participants into teams in seat order. */
  setMode(session: Session, mode: RoomMode, preset?: TeamPreset, friendlyFire?: boolean): Room {
    const room = this.forSession(session);
    this.requireHost(room, session);
    this.requireWaiting(room);
    if (mode !== 'free' && mode !== 'teams') throw new Error('Mode inconnu.');
    room.mode = mode;
    if (friendlyFire !== undefined) room.friendlyFire = friendlyFire;
    if (mode === 'teams' && preset) {
      // Both teams always get somebody: 2v2 splits the table in half, 3v1 leaves a single player against the rest.
      const seated = room.slots.flatMap((slot, index) => slot.kind === 'empty' ? [] : [index]);
      const second = preset === '3v1' ? 1 : Math.floor(seated.length / 2);
      seated.forEach((index, order) => { room.teams[index] = order < seated.length - second ? 0 : 1; });
    }
    this.unready(room);
    return room;
  }

  setTeam(session: Session, slotIndex: number, team: 0 | 1): Room {
    const room = this.forSession(session);
    this.requireHost(room, session);
    this.requireWaiting(room);
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > 3) throw new Error('Emplacement invalide.');
    if (team !== 0 && team !== 1) throw new Error('Équipe inconnue.');
    room.teams[slotIndex] = team;
    this.unready(room);
    return room;
  }

  /** Who plays for which team in the match about to start, or undefined for a free-for-all. */
  matchTeams(room: Room): Record<string, 0 | 1> | undefined {
    if (room.mode !== 'teams') return undefined;
    return Object.fromEntries(room.slots.flatMap((slot, index) => slot.kind === 'empty' ? [] : [[slot.playerId, room.teams[index]!] as const]));
  }

  start(session: Session, countdownMs: number): Room {
    const room = this.forSession(session);
    this.requireHost(room, session);
    this.requireWaiting(room);
    if (room.slots.filter(slot => slot.kind !== 'empty').length < 2) throw new Error('Deux participants minimum sont nécessaires.');
    if (room.mode === 'teams' && new Set(Object.values(this.matchTeams(room)!)).size < 2) throw new Error('Chaque équipe doit compter au moins un participant.');
    if (room.slots.some(slot => slot.kind === 'human' && (!slot.ready || !slot.connected))) {
      throw new Error('Tous les joueurs humains doivent être connectés et prêts.');
    }
    room.status = 'starting';
    room.playedLayout = room.mapLayout === 'random' ? this.pickLayout() : room.mapLayout;
    room.countdownEndsAt = this.now() + countdownMs;
    room.lastActivityAt = this.now();
    return room;
  }

  rematch(session: Session): Room {
    const room = this.forSession(session);
    this.requireHost(room, session);
    if (room.status !== 'finished') throw new Error('La manche doit être terminée avant de rejouer.');
    room.status = 'waiting';
    room.currentMatchId = null;
    room.countdownEndsAt = null;
    room.playedLayout = null;
    for (const slot of room.slots) if (slot.kind === 'human') slot.ready = false;
    room.lastActivityAt = this.now();
    return room;
  }

  connection(session: Session, connected: boolean): Room | null {
    if (!session.roomId) return null;
    const room = this.rooms.get(session.roomId);
    if (!room) return null;
    const slot = room.slots.find(slot => slot.kind === 'human' && slot.sessionId === session.id);
    if (slot?.kind === 'human') { slot.connected = connected; if (!connected) slot.ready = false; }
    room.lastActivityAt = this.now();
    return room;
  }

  leave(session: Session): Room | null {
    const room = this.forSession(session);
    if (room.status === 'playing' || room.status === 'starting') throw new Error('Attendez la fin de la manche pour quitter le salon.');
    const index = room.slots.findIndex(slot => slot.kind === 'human' && slot.sessionId === session.id);
    room.slots[index] = { kind: 'empty' };
    session.roomId = null;
    const humans = room.slots.filter((slot): slot is HumanSlot => slot.kind === 'human');
    if (!humans.length) { this.rooms.delete(room.id); return null; }
    if (room.hostSessionId === session.id) room.hostSessionId = (humans.find(slot => slot.connected) ?? humans[0]!).sessionId;
    room.lastActivityAt = this.now();
    return room;
  }

  publicState(room: Room): RoomPublicState {
    const host = room.slots.find(slot => slot.kind === 'human' && slot.sessionId === room.hostSessionId);
    return {
      id: room.id, inviteCode: room.inviteCode, status: room.status,
      hostPlayerId: host && host.kind === 'human' ? host.playerId : '',
      slots: room.slots.map((slot, index) => {
        if (slot.kind === 'empty') return { kind: 'empty' };
        if (slot.kind === 'bot') return { kind: 'bot', playerId: slot.playerId, name: slot.name, botKind: slot.botKind, appearance: { ...slot.appearance }, team: room.teams[index]! };
        return { kind: 'human', playerId: slot.playerId, name: slot.name, ready: slot.ready, connected: slot.connected, appearance: { ...slot.appearance }, team: room.teams[index]! };
      }),
      currentMatchId: room.currentMatchId, countdownEndsAt: room.countdownEndsAt,
      availableBotKinds: [...this.availableBotKinds], mapLayout: room.mapLayout, playedLayout: room.playedLayout,
      mode: room.mode, friendlyFire: room.friendlyFire,
    };
  }

  all(): Room[] { return [...this.rooms.values()]; }
  delete(id: string): void { this.rooms.delete(id); }
  clear(): void { this.rooms.clear(); }
  private humanSlot(session: Session, appearance: Appearance): HumanSlot {
    return { kind: 'human', sessionId: session.id, playerId: session.playerId, name: session.name, ready: false, connected: true, appearance };
  }
  /** Seat-based starter look whose color is not already used in the room. */
  private freshAppearance(room: Room, seat: number): Appearance {
    const used = new Set(room.slots.flatMap(slot => slot.kind === 'empty' ? [] : [slot.appearance.color]));
    const appearance = defaultAppearance(seat);
    if (used.has(appearance.color)) appearance.color = COLOR_PALETTES.findIndex((_, index) => !used.has(index));
    return appearance;
  }
  /** A rule everyone has to agree to changed: they must accept the new version before the match can start. */
  private unready(room: Room): void {
    for (const slot of room.slots) if (slot.kind === 'human') slot.ready = false;
    room.lastActivityAt = this.now();
  }
  private requireWaiting(room: Room): void { if (room.status !== 'waiting') throw new Error('Le salon n’est pas en attente.'); }
  private requireHost(room: Room, session: Session): void { if (room.hostSessionId !== session.id) throw new Error('Action réservée à l’hôte.'); }
}
