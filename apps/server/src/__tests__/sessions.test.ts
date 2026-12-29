import { describe, expect, it } from 'vitest';
import { SessionManager } from '../sessions/session-manager';

describe('Session identity and input contract', () => {
  it('requires a secret and does not use a socket as identity', () => {
    const manager = new SessionManager();
    const session = manager.create('Ada', 'socket-a');
    expect(session.playerId).not.toBe('socket-a');
    expect(() => manager.authenticate(session.id, 'x'.repeat(64))).toThrow('invalide');
    expect(manager.authenticate(session.id, session.token)).toBe(session);
    manager.bind(session, 'socket-b');
    expect(manager.disconnect(session.id, 'socket-a')).toBe(false);
    expect(session.socketId).toBe('socket-b');
  });

  it('rejects reordered inputs and translates one new bomb press into one pulse', () => {
    let now = 1_000;
    const manager = new SessionManager(() => now);
    const session = manager.create('Ada', 'socket');
    expect(manager.acceptInput(session, { seq: 1, direction: 'right', secondary: 'up', bombPressId: 1 })).toBe(true);
    expect(manager.command(session)).toEqual({ direction: 'right', secondary: 'up', placeBomb: true });
    expect(manager.command(session)).toEqual({ direction: 'right', secondary: 'up', placeBomb: false });
    expect(manager.acceptInput(session, { seq: 1, direction: 'left', bombPressId: 2 })).toBe(false);
    expect(manager.acceptInput(session, { seq: 0, direction: 'left', bombPressId: 2 })).toBe(false);
    expect(manager.acceptInput(session, { seq: 2, direction: 'right', bombPressId: 0 })).toBe(false);
    now += 251;
    expect(manager.command(session)).toEqual({ direction: null, placeBomb: false });
  });

  it('neutralizes disconnection and starts a fresh sequence after authenticated reconnection', () => {
    const manager = new SessionManager(() => 1_000);
    const session = manager.create('Ada', 'socket-a');
    manager.acceptInput(session, { seq: 400, direction: 'down', bombPressId: 10 });
    manager.disconnect(session.id, 'socket-a');
    expect(manager.command(session)).toEqual({ direction: null, placeBomb: false });
    manager.bind(manager.authenticate(session.id, session.token), 'socket-b');
    expect(manager.command(session)).toEqual({ direction: null, placeBomb: false });
    expect(manager.acceptInput(session, { seq: 1, direction: 'left', bombPressId: 0 })).toBe(true);
    expect(manager.command(session)).toEqual({ direction: 'left', placeBomb: false });
  });

  it('starts every match with clean counters, so an earlier press can never fire on the first tick', () => {
    const manager = new SessionManager(() => 1_000);
    const session = manager.create('Ada', 'socket');
    manager.acceptInput(session, { seq: 50, direction: 'up', bombPressId: 7 });
    manager.startMatch(session);
    expect(manager.command(session)).toEqual({ direction: null, placeBomb: false });
    // The client restarts at zero too: its first packets neither lose nor invent a press.
    expect(manager.acceptInput(session, { seq: 1, direction: 'up', bombPressId: 0 })).toBe(true);
    expect(manager.command(session)).toEqual({ direction: 'up', placeBomb: false });
    expect(manager.acceptInput(session, { seq: 2, direction: 'up', bombPressId: 1 })).toBe(true);
    expect(manager.command(session)).toEqual({ direction: 'up', placeBomb: true });
  });
});
