import { afterEach, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request as rawRequest } from 'node:http';
import { DEFAULT_CONFIG, type PublicGameSnapshot } from '@bomberman/game-core';
import { replayMatch, validCommand } from '@bomberman/bot-agents';
import type { Ack, RoomSessionResult, RoomPublicState } from '@bomberman/protocol';
import { createGameServer } from '../index';

const servers: ReturnType<typeof createGameServer>[] = [];
const clients: Socket[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect();
  await Promise.all(servers.splice(0).map(server => server.close()));
});

function once<T>(socket: Socket, event: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { socket.off(event, listener); reject(new Error(`Missing event ${event}`)); }, 3_000);
    const listener = (value: T): void => { clearTimeout(timeout); resolve(value); };
    socket.once(event, listener);
  });
}
async function clientAt(url: string): Promise<Socket> {
  const socket = connect(url, { transports: ['websocket'], reconnection: false, forceNew: true });
  clients.push(socket);
  await once(socket, 'connect');
  return socket;
}
function request<T extends object = Record<never, never>>(socket: Socket, event: string, payload: object): Promise<Ack<T>> {
  return new Promise((resolve, reject) => {
    socket.timeout(3_000).emit(event, payload, (error: Error | null, response: Ack<T>) => error ? reject(error) : resolve(response));
  });
}
function success<T extends object>(result: Ack<T>): T & { ok: true } {
  if (!result.ok) throw new Error(result.error);
  return result;
}

describe('Socket.IO authoritative gateway', () => {
  it('plays a heuristic bot from public data only and keeps the match replayable', async () => {
    const server = createGameServer({ countdownMs: 0, autoTick: false, seedFactory: () => 42 }); servers.push(server);
    const host = await clientAt(await server.listen(0));
    const created = success(await request<RoomSessionResult>(host, 'room:create', { name: 'Ada' }));
    expect(created.room.availableBotKinds).toEqual(['heuristic']);
    const configured = success(await request<{ room: RoomPublicState }>(host, 'room:configure', { slotIndex: 1, botKind: 'heuristic' }));
    const bot = configured.room.slots[1]!;
    if (bot.kind !== 'bot') throw new Error('Expected a bot slot');
    success(await request(host, 'room:ready', { ready: true }));
    success(await request(host, 'room:start', {}));
    const match = server.matches.get(created.room.id)!;
    for (let tick = 0; tick < 60; tick++) server.tickRoom(created.room.id);
    expect(match.state.tick).toBe(60);
    for (const frame of match.commands) expect(validCommand(frame.commands[bot.playerId])).toBe(true);
    expect(match.commands.some(frame => frame.commands[bot.playerId]!.direction !== null || frame.commands[bot.playerId]!.placeBomb)).toBe(true);
    expect(replayMatch(match.exportReplay())).toEqual(match.state);
  });

  it('broadcasts looks, refuses stolen colors and rejects malformed appearance payloads', async () => {
    const server = createGameServer({ autoTick: false }); servers.push(server);
    const url = await server.listen(0);
    const host = await clientAt(url); const guest = await clientAt(url);
    const created = success(await request<RoomSessionResult>(host, 'room:create', { name: 'Ada' }));
    const joined = success(await request<RoomSessionResult>(guest, 'room:join', { inviteCode: created.room.inviteCode, name: 'Lin' }));
    const hostSlot = joined.room.slots[0]!; const guestSlot = joined.room.slots[1]!;
    if (hostSlot.kind !== 'human' || guestSlot.kind !== 'human') throw new Error('Expected two humans');
    expect(hostSlot.appearance.color).not.toBe(guestSlot.appearance.color);

    const seen = once<RoomPublicState>(host, 'room:update');
    const look = { ...guestSlot.appearance, head: 4, hat: 6, face: 4 };
    success(await request(guest, 'room:appearance', { appearance: look }));
    expect((await seen).slots[1]).toMatchObject({ kind: 'human', appearance: look });

    expect(await request(guest, 'room:appearance', { appearance: { ...look, color: hostSlot.appearance.color } })).toMatchObject({ ok: false });
    expect(await request(guest, 'room:appearance', { appearance: { ...look, head: 500 } })).toMatchObject({ ok: false });
    expect(await request(guest, 'room:appearance', { appearance: look, playerId: hostSlot.playerId })).toMatchObject({ ok: false });
    const stored = server.rooms.publicState(server.rooms.get(created.room.id)).slots[0]!;
    expect(stored).toMatchObject({ kind: 'human', appearance: hostSlot.appearance });
  });

  it('varies bot behaviour with its own seed on an identical map, and replays stay exact', async () => {
    const runMatch = async (botSeed: number) => {
      const server = createGameServer({ countdownMs: 0, autoTick: false, seedFactory: () => 42, botSeedFactory: () => botSeed, mapPicker: () => 'classic' }); servers.push(server);
      const host = await clientAt(await server.listen(0));
      const created = success(await request<RoomSessionResult>(host, 'room:create', { name: 'Ada' }));
      success(await request(host, 'room:configure', { slotIndex: 1, botKind: 'heuristic' }));
      success(await request(host, 'room:configure', { slotIndex: 2, botKind: 'heuristic' }));
      success(await request(host, 'room:ready', { ready: true }));
      success(await request(host, 'room:start', {}));
      const match = server.matches.get(created.room.id)!;
      const tiles = JSON.stringify(match.state.map.tiles);
      for (let tick = 0; tick < 240; tick++) server.tickRoom(created.room.id);
      expect(replayMatch(match.exportReplay())).toEqual(match.state);
      const moves = match.commands.map(frame => Object.values(frame.commands).map(command => `${command.direction}:${command.placeBomb}`).join()).join('|');
      return { tiles, moves };
    };
    const [first, second] = [await runMatch(1), await runMatch(2)];
    expect(first.tiles).toBe(second.tiles);
    expect(first.moves).not.toBe(second.moves);
  });

  it('resolves a random room to one map for everyone and plays it', async () => {
    const server = createGameServer({ countdownMs: 0, autoTick: false, seedFactory: () => 42, mapPicker: () => 'serpent' }); servers.push(server);
    const host = await clientAt(await server.listen(0));
    const created = success(await request<RoomSessionResult>(host, 'room:create', { name: 'Ada' }));
    success(await request(host, 'room:map', { layout: 'random' }));
    success(await request(host, 'room:configure', { slotIndex: 1, botKind: 'heuristic' }));
    success(await request(host, 'room:ready', { ready: true }));
    const update = once<RoomPublicState>(host, 'room:update');
    success(await request(host, 'room:start', {}));
    expect(await update).toMatchObject({ mapLayout: 'random', playedLayout: 'serpent' });
    const match = server.matches.get(created.room.id)!;
    expect(match.state.config.mapLayout).toBe('serpent');
    // The serpent's long wall on row 3 proves the drawn map, not the default, was generated.
    expect(match.state.map.tiles[3]!.slice(0, 10).every(tile => tile === 'wall')).toBe(true);
  });

  it('turns a diagonal press into movement along the wall, end to end', async () => {
    const server = createGameServer({ countdownMs: 0, autoTick: false, seedFactory: () => 42, mapPicker: () => 'classic' }); servers.push(server);
    const host = await clientAt(await server.listen(0));
    const created = success(await request<RoomSessionResult>(host, 'room:create', { name: 'Ada' }));
    success(await request(host, 'room:configure', { slotIndex: 1, botKind: 'heuristic' }));
    success(await request(host, 'room:ready', { ready: true }));
    success(await request(host, 'room:start', {}));
    const match = server.matches.get(created.room.id)!;
    const me = match.state.players[created.session.playerId]!;
    // Beside the pillar at (2,2), too low to turn right: right alone is blocked, right + up must climb.
    me.position = { x: 1680, y: 2300 };
    host.emit('player:input', { seq: 1, direction: 'right', bombPressId: 0 });
    await request(host, 'room:ready', { ready: true });
    server.tickRoom(created.room.id);
    expect(match.state.players[created.session.playerId]!.position).toEqual({ x: 1680, y: 2300 });
    host.emit('player:input', { seq: 2, direction: 'right', secondary: 'up', bombPressId: 0 });
    await request(host, 'room:ready', { ready: true });
    server.tickRoom(created.room.id);
    expect(match.state.players[created.session.playerId]!.position.y).toBeLessThan(2300);
    expect(match.commands.at(-1)!.commands[created.session.playerId]).toMatchObject({ direction: 'right', secondary: 'up' });
  });

  it('plays the map chosen by the host and rejects unknown maps', async () => {
    const server = createGameServer({ countdownMs: 0, autoTick: false, seedFactory: () => 42 }); servers.push(server);
    const host = await clientAt(await server.listen(0));
    const created = success(await request<RoomSessionResult>(host, 'room:create', { name: 'Ada' }));
    expect(await request(host, 'room:map', { layout: 'maze' })).toMatchObject({ ok: false });
    expect(await request(host, 'room:map', { layout: 'islands', extra: true })).toMatchObject({ ok: false });
    expect(created.room.mapLayout).toBe('random');
    const updated = success(await request<{ room: RoomPublicState }>(host, 'room:map', { layout: 'islands' }));
    expect(updated.room.mapLayout).toBe('islands');
    success(await request(host, 'room:configure', { slotIndex: 1, botKind: 'heuristic' }));
    success(await request(host, 'room:ready', { ready: true }));
    success(await request(host, 'room:start', {}));
    const match = server.matches.get(created.room.id)!;
    expect(match.state.config.mapLayout).toBe('islands');
    expect(server.rooms.publicState(server.rooms.get(created.room.id)).playedLayout).toBe('islands');
    expect(match.state.map.tiles[3]![3]).toBe('wall');
    expect(match.state.map.tiles[2]![2]).not.toBe('wall');
  });

  it('sets up and plays a 3 against 1 team match, host-only, replayable', async () => {
    const server = createGameServer({ countdownMs: 0, autoTick: false, seedFactory: () => 42, mapPicker: () => 'classic' }); servers.push(server);
    const url = await server.listen(0);
    const host = await clientAt(url); const guest = await clientAt(url);
    const created = success(await request<RoomSessionResult>(host, 'room:create', { name: 'Ada' }));
    success(await request<RoomSessionResult>(guest, 'room:join', { inviteCode: created.room.inviteCode, name: 'Lin' }));
    expect(created.room).toMatchObject({ mode: 'free', friendlyFire: true });
    expect(await request(guest, 'room:mode', { mode: 'teams', preset: '3v1' })).toMatchObject({ ok: false });
    expect(await request(guest, 'room:team', { slotIndex: 0, team: 1 })).toMatchObject({ ok: false });
    expect(await request(host, 'room:mode', { mode: 'chaos' })).toMatchObject({ ok: false });
    expect(await request(host, 'room:mode', { mode: 'teams', extra: 1 })).toMatchObject({ ok: false });
    expect(await request(host, 'room:team', { slotIndex: 0, team: 2 })).toMatchObject({ ok: false });
    expect(await request(host, 'room:team', { slotIndex: 7, team: 1 })).toMatchObject({ ok: false });
    success(await request(host, 'room:configure', { slotIndex: 2, botKind: 'heuristic' }));
    success(await request(host, 'room:configure', { slotIndex: 3, botKind: 'heuristic' }));
    success(await request(host, 'room:ready', { ready: true }));
    success(await request(guest, 'room:ready', { ready: true }));
    const configured = success(await request<{ room: RoomPublicState }>(host, 'room:mode', { mode: 'teams', preset: '3v1', friendlyFire: false }));
    expect(configured.room).toMatchObject({ mode: 'teams', friendlyFire: false });
    expect(configured.room.slots.map(slot => slot.kind === 'empty' ? null : slot.team)).toEqual([0, 0, 0, 1]);
    // Changing a rule asks everybody to accept it again.
    expect(await request(host, 'room:start', {})).toMatchObject({ ok: false });
    success(await request(host, 'room:ready', { ready: true }));
    success(await request(guest, 'room:ready', { ready: true }));
    // Both teams need someone.
    for (const slotIndex of [0, 1, 2, 3]) success(await request(host, 'room:team', { slotIndex, team: 0 }));
    success(await request(host, 'room:ready', { ready: true })); success(await request(guest, 'room:ready', { ready: true }));
    expect(await request(host, 'room:start', {})).toMatchObject({ ok: false, error: expect.stringContaining('équipe') });
    success(await request(host, 'room:team', { slotIndex: 3, team: 1 }));
    success(await request(host, 'room:ready', { ready: true })); success(await request(guest, 'room:ready', { ready: true }));
    const started = once<PublicGameSnapshot>(host, 'game:start');
    success(await request(host, 'room:start', {}));
    const snapshot = await started;
    expect(snapshot.players.map(player => player.team).sort()).toEqual([0, 0, 0, 1]);
    expect(snapshot.rules.friendlyFire).toBe(false);
    const solo = snapshot.players.find(player => player.team === 1)!;
    expect(solo.stats).toMatchObject({ bombCapacity: 2, blastRange: 3 });
    const match = server.matches.get(created.room.id)!;
    for (let tick = 0; tick < 240; tick++) server.tickRoom(created.room.id);
    expect(replayMatch(match.exportReplay())).toEqual(match.state);
    expect(match.exportReplay().teams).toBeDefined();
    expect(await request(host, 'room:mode', { mode: 'free' })).toMatchObject({ ok: false });
  });

  it('runs a private match, guards host actions and broadcasts the same official result', async () => {
    const config = structuredClone(DEFAULT_CONFIG); config.bomb.fuseTicks = 3;
    const server = createGameServer({ config, countdownMs: 0, autoTick: false, seedFactory: () => 42 }); servers.push(server);
    const url = await server.listen(0);
    expect(await (await fetch(`${url}/health`)).json()).toEqual({ status: 'ok' });
    const host = await clientAt(url); const guest = await clientAt(url);
    const created = success(await request<RoomSessionResult>(host, 'room:create', { name: 'Ada' }));
    const joined = success(await request<RoomSessionResult>(guest, 'room:join', { inviteCode: created.room.inviteCode, name: 'Lin' }));
    expect(joined.room.id).toBe(created.room.id);
    expect(await request(guest, 'room:configure', { slotIndex: 2, botKind: 'heuristic' })).toMatchObject({ ok: false });
    expect(await request(guest, 'room:start', {})).toMatchObject({ ok: false });
    expect(await request(host, 'room:start', {})).toMatchObject({ ok: false });
    expect(await request(host, 'room:start', { seed: 42 })).toMatchObject({ ok: false });
    expect(server.rooms.get(created.room.id).status).toBe('waiting');
    expect(await request(host, 'room:configure', { slotIndex: 2, botKind: 'unknown' })).toMatchObject({ ok: false });
    success(await request(host, 'room:ready', { ready: true }));
    success(await request(guest, 'room:ready', { ready: true }));
    const startedHost = once<PublicGameSnapshot>(host, 'game:start');
    const startedGuest = once<PublicGameSnapshot>(guest, 'game:start');
    success(await request(host, 'room:start', {}));
    const [hostSnapshot, guestSnapshot] = await Promise.all([startedHost, startedGuest]);
    expect(hostSnapshot).toEqual(guestSnapshot);
    expect(JSON.stringify(hostSnapshot)).not.toMatch(/hiddenPowerUps|pendingPowerUps|"seed"|ownerCanExit|ownerIds|rechargeAtTick|immuneUntilTick|bonuses/);
    const initialHostX = hostSnapshot.players.find(player => player.id === created.session.playerId)!.position.x;
    guest.emit('player:input', { seq: 1, direction: 'right', bombPressId: 1, playerId: created.session.playerId });
    await request(guest, 'room:ready', { ready: false }); // Flush earlier packets on the same connection.
    server.tickRoom(created.room.id);
    expect(server.matches.get(created.room.id)!.state.players[created.session.playerId]!.position.x).toBe(initialHostX);
    expect(Object.keys(server.matches.get(created.room.id)!.state.bombs)).toHaveLength(0);
    host.emit('player:input', { seq: 1, direction: null, bombPressId: 1 });
    await request(host, 'room:ready', { ready: true });
    server.tickRoom(created.room.id);
    expect(Object.keys(server.matches.get(created.room.id)!.state.bombs)).toHaveLength(1);
    const overHost = once(host, 'game:over'); const overGuest = once(guest, 'game:over');
    for (let tick = 0; tick < 3; tick++) server.tickRoom(created.room.id);
    const results = await Promise.all([overHost, overGuest]);
    expect(results[0]).toEqual(results[1]);
    expect(results[0]).toMatchObject({ result: { winnerId: joined.session.playerId, reason: 'last-survivor' } });
    const match = server.matches.get(created.room.id)!;
    expect(replayMatch(match.exportReplay())).toEqual(match.state);
    expect(await request(guest, 'room:rematch', {})).toMatchObject({ ok: false });
    const waiting = success(await request<{ room: RoomPublicState }>(host, 'room:rematch', {}));
    expect(waiting.room.status).toBe('waiting');
    success(await request(host, 'room:ready', { ready: true }));
    success(await request(guest, 'room:ready', { ready: true }));
    const rematchStart = once<PublicGameSnapshot>(host, 'game:start');
    success(await request(host, 'room:start', {}));
    expect((await rematchStart).matchId).not.toBe(hostSnapshot.matchId);
  });

  it('authenticates reconnections, neutralizes missing clients, resynchronizes and revokes an old socket', async () => {
    const server = createGameServer({ countdownMs: 0, autoTick: false, seedFactory: () => 7 }); servers.push(server);
    const url = await server.listen(0);
    const host = await clientAt(url);
    const created = success(await request<RoomSessionResult>(host, 'room:create', { name: 'Ada' }));
    success(await request(host, 'room:configure', { slotIndex: 1, botKind: 'heuristic' }));
    success(await request(host, 'room:ready', { ready: true }));
    success(await request(host, 'room:start', {}));
    host.emit('player:input', { seq: 50, direction: 'right', bombPressId: 0 });
    await request(host, 'room:ready', { ready: true });
    server.tickRoom(created.room.id);
    const before = { ...server.matches.get(created.room.id)!.state.players[created.session.playerId]!.position };
    host.disconnect();
    await expect.poll(() => server.sessions.get(created.session.sessionId).socketId).toBeNull();
    server.tickRoom(created.room.id);
    expect(server.matches.get(created.room.id)!.state.players[created.session.playerId]!.position).toEqual(before);
    const attacker = await clientAt(url);
    expect(await request(attacker, 'session:resume', { sessionId: created.session.sessionId, token: '0'.repeat(64) })).toMatchObject({ ok: false });
    const resumed = success(await request<RoomSessionResult>(attacker, 'session:resume', { sessionId: created.session.sessionId, token: created.session.token }));
    expect(resumed.session.playerId).toBe(created.session.playerId);
    expect(resumed.snapshot?.tick).toBe(2);
    expect(resumed.snapshot?.players.find(player => player.id === created.session.playerId)?.position).toEqual(before);
    attacker.emit('player:input', { seq: 1, direction: 'right', bombPressId: 0 });
    await request(attacker, 'room:ready', { ready: true });
    server.tickRoom(created.room.id);
    expect(server.matches.get(created.room.id)!.state.players[created.session.playerId]!.position.x).toBeGreaterThan(before.x);
    const takeover = await clientAt(url);
    const disconnected = once(attacker, 'disconnect');
    success(await request(takeover, 'session:resume', { sessionId: created.session.sessionId, token: created.session.token }));
    await disconnected;
    expect(server.sessions.get(created.session.sessionId).socketId).toBe(takeover.id);
  });

  it('cleans up idle disconnected rooms and invalidates their credentials', async () => {
    let now = 1_000;
    const server = createGameServer({ autoTick: false, now: () => now, roomIdleTtlMs: 100 }); servers.push(server);
    const url = await server.listen(0); const host = await clientAt(url);
    const created = success(await request<RoomSessionResult>(host, 'room:create', { name: 'Ada' }));
    host.disconnect();
    await expect.poll(() => server.sessions.get(created.session.sessionId).socketId).toBeNull();
    now += 101; server.cleanup();
    expect(() => server.rooms.get(created.room.id)).toThrow('expiré');
    expect(() => server.sessions.authenticate(created.session.sessionId, created.session.token)).toThrow('expirée');
  });

  it('cancels a countdown if a participant disconnects and serves the built client safely', async () => {
    const staticDirectory = await mkdtemp(join(tmpdir(), 'bomberman-static-test-'));
    try {
      await writeFile(join(staticDirectory, 'index.html'), '<html><title>Bomberman</title></html>');
      await writeFile(join(staticDirectory, 'app.js'), 'console.log("Bomberman");');
      const server = createGameServer({ autoTick: false, countdownMs: 25, staticDirectory }); servers.push(server);
      const url = await server.listen(0);
      const index = await fetch(url);
      expect(index.status).toBe(200);
      expect(index.headers.get('content-type')).toContain('text/html');
      expect(await index.text()).toContain('Bomberman');
      expect((await fetch(`${url}/app.js`)).headers.get('content-type')).toContain('javascript');
      expect((await fetch(`${url}/missing.js`)).status).toBe(404);
      expect((await fetch(`${url}/%2e%2e%2foutside`)).status).toBe(403);
      expect((await fetch(`${url}/health`, { method: 'HEAD' })).status).toBe(200);
      expect(await (await fetch(`${url}/health`, { method: 'HEAD' })).text()).toBe('');
      expect((await fetch(`${url}/app.js`, { method: 'POST' })).status).toBe(405);
      const malformedStatus = await new Promise<number | undefined>((resolveStatus, reject) => {
        const request = rawRequest(url, { path: 'http://[invalid' }, response => { response.resume(); resolveStatus(response.statusCode); });
        request.once('error', reject); request.end();
      });
      expect(malformedStatus).toBe(400);
      const host = await clientAt(url);
      const created = success(await request<RoomSessionResult>(host, 'room:create', { name: 'Ada' }));
      success(await request(host, 'room:configure', { slotIndex: 1, botKind: 'heuristic' }));
      success(await request(host, 'room:ready', { ready: true }));
      const starting = success(await request<{ room: RoomPublicState }>(host, 'room:start', {}));
      expect(starting.room.status).toBe('starting');
      host.disconnect();
      await expect.poll(() => server.rooms.get(created.room.id).status).toBe('waiting');
      expect(server.matches.has(created.room.id)).toBe(false);
    } finally { await rm(staticDirectory, { recursive: true, force: true }); }
  });
});
