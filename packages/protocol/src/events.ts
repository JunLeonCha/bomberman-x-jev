import type { Appearance } from './appearance';
import type { MapChoice } from './maps';
import type { GameEvent, GameState, MapLayoutId, PublicGameSnapshot } from '@bomberman/game-core';

export type BotKind = 'heuristic';
export type RoomStatus = 'waiting' | 'starting' | 'playing' | 'finished';
/** `free`: everyone for themselves. `teams`: two teams (0 and 1), each slot belongs to one of them. */
export type RoomMode = 'free' | 'teams';
export type TeamPreset = '2v2' | '3v1';
export type PublicRoomSlot =
  | { kind: 'empty' }
  | { kind: 'human'; playerId: string; name: string; ready: boolean; connected: boolean; appearance: Appearance; team: 0 | 1 }
  | { kind: 'bot'; playerId: string; name: string; botKind: BotKind; appearance: Appearance; team: 0 | 1 };

export interface RoomPublicState {
  id: string;
  inviteCode: string;
  hostPlayerId: string;
  status: RoomStatus;
  slots: PublicRoomSlot[];
  currentMatchId: string | null;
  countdownEndsAt: number | null;
  availableBotKinds: BotKind[];
  /** What the host asked for. */
  mapLayout: MapChoice;
  /** The map actually played, resolved when the match is launched; null while waiting. */
  playedLayout: MapLayoutId | null;
  mode: RoomMode;
  /** Only meaningful in `teams` mode: whether flames also kill the lighter's teammates. */
  friendlyFire: boolean;
}

/** Sent only to the owning connection. Never included in a room broadcast. */
export interface SessionCredentials {
  sessionId: string;
  token: string;
  playerId: string;
}

export type Ack<T extends object = Record<never, never>> = ({ ok: true } & T) | { ok: false; error: string };
export type Reply<T extends object = Record<never, never>> = (result: Ack<T>) => void;
export interface InputPacket {
  seq: number;
  direction: 'up' | 'down' | 'left' | 'right' | null;
  /** Another held direction, used by the server only when `direction` goes nowhere (diagonal presses). */
  secondary?: 'up' | 'down' | 'left' | 'right' | null;
  bombPressId: number;
}
export interface RoomSessionResult {
  session: SessionCredentials;
  room: RoomPublicState;
  snapshot?: PublicGameSnapshot;
}
export interface NetworkGameEvent {
  id: string;
  matchId: string;
  event: GameEvent;
}

export interface ClientToServerEvents {
  'room:create': (payload: { name: string }, reply: Reply<RoomSessionResult>) => void;
  'room:join': (payload: { inviteCode: string; name: string }, reply: Reply<RoomSessionResult>) => void;
  'session:resume': (payload: { sessionId: string; token: string }, reply: Reply<RoomSessionResult>) => void;
  'room:ready': (payload: { ready: boolean }, reply: Reply<{ room: RoomPublicState }>) => void;
  'room:appearance': (payload: { appearance: Appearance }, reply: Reply<{ room: RoomPublicState }>) => void;
  'room:map': (payload: { layout: MapChoice }, reply: Reply<{ room: RoomPublicState }>) => void;
  'room:mode': (payload: { mode: RoomMode; preset?: TeamPreset; friendlyFire?: boolean }, reply: Reply<{ room: RoomPublicState }>) => void;
  'room:team': (payload: { slotIndex: number; team: 0 | 1 }, reply: Reply<{ room: RoomPublicState }>) => void;
  'room:configure': (payload: { slotIndex: number; botKind: BotKind | null }, reply: Reply<{ room: RoomPublicState }>) => void;
  'room:start': (payload: Record<string, never>, reply: Reply<{ room: RoomPublicState }>) => void;
  'room:rematch': (payload: Record<string, never>, reply: Reply<{ room: RoomPublicState }>) => void;
  'room:leave': (payload: Record<string, never>, reply: Reply) => void;
  'player:input': (payload: InputPacket) => void;
}

export interface ServerToClientEvents {
  'server:info': (info: { availableBotKinds: BotKind[]; tickRate: number }) => void;
  'room:update': (room: RoomPublicState) => void;
  'game:start': (snapshot: PublicGameSnapshot) => void;
  'game:snapshot': (snapshot: PublicGameSnapshot) => void;
  'game:event': (event: NetworkGameEvent) => void;
  'game:over': (result: { matchId: string; result: GameState['result'] }) => void;
  'server:error': (message: string) => void;
}

export type { PublicGameSnapshot } from '@bomberman/game-core';
