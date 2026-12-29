import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { GameCommand } from '@bomberman/game-core';
import type { InputPacket, SessionCredentials } from '@bomberman/protocol';

export interface Session {
  id: string;
  token: string;
  playerId: string;
  name: string;
  socketId: string | null;
  roomId: string | null;
  input: InputPacket;
  consumedBombPressId: number;
  inputAt: number;
}

export class SessionManager {
  private readonly sessions = new Map<string, Session>();

  constructor(private readonly now: () => number = Date.now, private readonly inputTimeoutMs = 250) {}

  create(name: string, socketId: string): Session {
    const session: Session = {
      id: randomUUID(), token: randomBytes(32).toString('hex'), playerId: randomUUID(), name,
      socketId, roomId: null, input: { seq: -1, direction: null, bombPressId: 0 },
      consumedBombPressId: 0, inputAt: 0,
    };
    this.sessions.set(session.id, session);
    return session;
  }

  get(id: string): Session {
    const session = this.sessions.get(id);
    if (!session) throw new Error('Session inconnue ou expirée.');
    return session;
  }

  authenticate(id: string, token: string): Session {
    const session = this.get(id);
    const supplied = Buffer.from(token);
    const expected = Buffer.from(session.token);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      throw new Error('Justificatif de session invalide.');
    }
    return session;
  }

  credentials(session: Session): SessionCredentials {
    return { sessionId: session.id, token: session.token, playerId: session.playerId };
  }

  bind(session: Session, socketId: string): string | null {
    const previous = session.socketId;
    session.socketId = socketId;
    // A new authenticated connection starts its own input sequence. The old socket
    // loses ownership before any packet from this generation can be accepted.
    if (previous !== socketId) {
      session.input = { seq: -1, direction: null, bombPressId: 0 };
      session.consumedBombPressId = 0;
    }
    this.neutralize(session);
    return previous;
  }

  disconnect(id: string, socketId: string): boolean {
    const session = this.sessions.get(id);
    if (!session || session.socketId !== socketId) return false;
    session.socketId = null;
    this.neutralize(session);
    return true;
  }

  acceptInput(session: Session, packet: InputPacket): boolean {
    if (!session.socketId || packet.seq <= session.input.seq || packet.bombPressId < session.input.bombPressId) return false;
    session.input = { ...packet };
    session.inputAt = this.now();
    return true;
  }

  command(session: Session): GameCommand {
    if (!session.socketId || this.now() - session.inputAt > this.inputTimeoutMs) {
      session.consumedBombPressId = session.input.bombPressId;
      return { direction: null, placeBomb: false };
    }
    const placeBomb = session.input.bombPressId > session.consumedBombPressId;
    session.consumedBombPressId = session.input.bombPressId;
    // The secondary key only travels when there is one, so plain commands keep their exact shape.
    return session.input.secondary ? { direction: session.input.direction, placeBomb, secondary: session.input.secondary } : { direction: session.input.direction, placeBomb };
  }

  /** A match starts from a clean slate: counters from an earlier match or lobby can never turn into a press. */
  startMatch(session: Session): void {
    session.input = { seq: -1, direction: null, bombPressId: 0 };
    session.consumedBombPressId = 0;
    session.inputAt = 0;
  }

  neutralize(session: Session): void {
    session.input.direction = null;
    session.consumedBombPressId = session.input.bombPressId;
    session.inputAt = 0;
  }

  remove(id: string): void { this.sessions.delete(id); }
  clear(): void { this.sessions.clear(); }
}
