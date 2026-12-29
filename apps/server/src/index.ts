import { randomInt, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { Server, type Socket } from 'socket.io';
import { DEFAULT_CONFIG, DEFAULT_MAP_LAYOUT, validateConfig, type GameConfig, type MapLayoutId } from '@bomberman/game-core';
import {
  configureSlotSchema, createRoomSchema, emptyPayloadSchema, inputPacketSchema, joinRoomSchema,
  readySchema, resumeSessionSchema, setAppearanceSchema, setMapSchema, setModeSchema, setTeamSchema, startRoomSchema, toPublicSnapshot,
  type BotKind, type ClientToServerEvents, type Reply, type RoomSessionResult, type ServerToClientEvents,
} from '@bomberman/protocol';
import { RoomManager, type Room } from './rooms/room-manager';
import { SessionManager, type Session } from './sessions/session-manager';
import { GameSession } from './simulation/game-session';
import { GameLoop } from './simulation/game-loop';

interface SocketData { sessionId?: string }
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

export interface GameServerOptions {
  config?: GameConfig;
  countdownMs?: number;
  inputTimeoutMs?: number;
  autoTick?: boolean;
  now?: () => number;
  allowedOrigins?: string[];
  staticDirectory?: string;
  maxRooms?: number;
  roomIdleTtlMs?: number;
  /** Server-only seam for deterministic integration tests; never supplied by clients. */
  seedFactory?: () => number;
  /** Same seam for bot behaviour. Drawn separately so bots learn nothing about the map seed. */
  botSeedFactory?: () => number;
  /** Seam for tests: which map a `random` room resolves to. */
  mapPicker?: () => MapLayoutId;
}

export function createGameServer(options: GameServerOptions = {}) {
  const now = options.now ?? Date.now;
  const config = validateConfig(options.config ?? DEFAULT_CONFIG);
  const countdownMs = options.countdownMs ?? 3_000;
  const roomIdleTtlMs = options.roomIdleTtlMs ?? 30 * 60_000;
  const availableBotKinds: BotKind[] = ['heuristic'];
  const sessions = new SessionManager(now, options.inputTimeoutMs);
  const rooms = new RoomManager(availableBotKinds, now, options.maxRooms, options.mapPicker);
  const matches = new Map<string, GameSession>();
  const countdowns = new Map<string, ReturnType<typeof setTimeout>>();
  const allowedOrigins = new Set(options.allowedOrigins ?? ['http://localhost:5173', 'http://127.0.0.1:5173']);
  const httpServer = createServer((request, response) => { void handleHttp(request, response, options.staticDirectory); });
  const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(httpServer, {
    maxHttpBufferSize: 4_096,
    cors: { origin: true },
    allowRequest: (request, callback) => {
      const origin = request.headers.origin;
      if (!origin) { callback(null, true); return; }
      let sameHost = false;
      try { sameHost = new URL(origin).host === request.headers.host; } catch { /* Invalid origins fail closed. */ }
      callback(null, allowedOrigins.has(origin) || sameHost);
    },
  });

  function broadcastRoom(room: Room): void { io.to(room.id).emit('room:update', rooms.publicState(room)); }
  function sessionFor(socket: GameSocket): Session {
    if (!socket.data.sessionId) throw new Error('Créez ou rejoignez un salon.');
    const session = sessions.get(socket.data.sessionId);
    if (session.socketId !== socket.id) throw new Error('Cette connexion ne possède plus la session.');
    return session;
  }
  function resultFor(session: Session, room: Room): RoomSessionResult {
    const match = matches.get(room.id);
    return {
      session: sessions.credentials(session), room: rooms.publicState(room),
      ...(match ? { snapshot: toPublicSnapshot(match.state) } : {}),
    };
  }
  function attach(socket: GameSocket, session: Session, room: Room): RoomSessionResult {
    socket.data.sessionId = session.id;
    void socket.join(room.id);
    broadcastRoom(room);
    return resultFor(session, room);
  }

  function begin(room: Room, seed: number): void {
    countdowns.delete(room.id);
    // A disconnected participant cancels the launch instead of silently starting them.
    if (room.slots.some(slot => slot.kind === 'human' && (!slot.connected || !slot.ready))) {
      room.status = 'waiting'; room.countdownEndsAt = null; broadcastRoom(room); return;
    }
    const matchId = randomUUID();
    for (const slot of room.slots) if (slot.kind === 'human') sessions.startMatch(sessions.get(slot.sessionId));
    const match = new GameSession(room, rooms.matchTeams(room), validateConfig({ ...config, mapLayout: room.playedLayout ?? DEFAULT_MAP_LAYOUT, teams: { ...config.teams, friendlyFire: room.friendlyFire } }), seed, matchId, options.botSeedFactory?.() ?? randomInt(0x100000000));
    matches.get(room.id)?.dispose();
    matches.set(room.id, match);
    room.currentMatchId = matchId; room.status = 'playing'; room.countdownEndsAt = null;
    broadcastRoom(room);
    io.to(room.id).emit('game:start', toPublicSnapshot(match.state));
  }

  function tickRoom(roomId: string): void {
    const match = matches.get(roomId);
    if (!match || match.state.phase !== 'playing' || match.room.status !== 'playing') return;
    const result = match.advance(sessions);
    result.events.forEach((event, index) => {
      io.to(roomId).emit('game:event', { id: `${result.state.matchId}:${result.state.tick}:${index}`, matchId: result.state.matchId, event });
    });
    if (result.state.tick % 2 === 0 || result.state.phase === 'finished') io.to(roomId).emit('game:snapshot', toPublicSnapshot(result.state));
    if (result.state.phase === 'finished') {
      match.room.status = 'finished'; match.room.lastActivityAt = now();
      broadcastRoom(match.room);
      io.to(roomId).emit('game:over', { matchId: result.state.matchId, result: result.state.result });
    }
  }

  function cleanup(): void {
    for (const room of rooms.all()) {
      if (room.slots.some(slot => slot.kind === 'human' && slot.connected) || now() - room.lastActivityAt < roomIdleTtlMs) continue;
      const timer = countdowns.get(room.id);
      if (timer) clearTimeout(timer);
      countdowns.delete(room.id);
      matches.get(room.id)?.dispose(); matches.delete(room.id);
      for (const slot of room.slots) if (slot.kind === 'human') sessions.remove(slot.sessionId);
      rooms.delete(room.id);
    }
  }

  io.on('connection', socket => {
    let rateWindow = now();
    let received = 0;
    const withinRate = (): boolean => {
      if (now() - rateWindow >= 1_000) { rateWindow = now(); received = 0; }
      return ++received <= 150;
    };
    function safely<T extends object>(reply: Reply<T> | undefined, action: () => T): void {
      if (typeof reply !== 'function') return;
      if (!withinRate()) { reply({ ok: false, error: 'Trop de requêtes. Réessayez dans un instant.' }); return; }
      try { reply({ ok: true, ...action() }); }
      catch (error) { reply({ ok: false, error: error instanceof Error ? error.message : 'Requête invalide.' }); }
    }
    socket.emit('server:info', { availableBotKinds: [...availableBotKinds], tickRate: config.tickRate });

    socket.on('room:create', (payload, reply) => safely(reply, () => {
      const { name } = createRoomSchema.parse(payload);
      if (socket.data.sessionId) throw new Error('Cette connexion possède déjà une session.');
      const session = sessions.create(name, socket.id);
      try { return attach(socket, session, rooms.create(session)); }
      catch (error) { sessions.remove(session.id); throw error; }
    }));
    socket.on('room:join', (payload, reply) => safely(reply, () => {
      const { inviteCode, name } = joinRoomSchema.parse(payload);
      if (socket.data.sessionId) throw new Error('Cette connexion possède déjà une session.');
      const session = sessions.create(name, socket.id);
      try { return attach(socket, session, rooms.join(inviteCode, session)); }
      catch (error) { sessions.remove(session.id); throw error; }
    }));
    socket.on('session:resume', (payload, reply) => safely(reply, () => {
      const { sessionId, token } = resumeSessionSchema.parse(payload);
      if (socket.data.sessionId && socket.data.sessionId !== sessionId) throw new Error('Cette connexion possède une autre session.');
      const session = sessions.authenticate(sessionId, token);
      const room = rooms.forSession(session);
      const previousSocketId = sessions.bind(session, socket.id);
      if (previousSocketId && previousSocketId !== socket.id) io.sockets.sockets.get(previousSocketId)?.disconnect(true);
      rooms.connection(session, true);
      return attach(socket, session, room);
    }));
    socket.on('room:ready', (payload, reply) => safely(reply, () => {
      const { ready } = readySchema.parse(payload);
      const room = rooms.ready(sessionFor(socket), ready); broadcastRoom(room); return { room: rooms.publicState(room) };
    }));
    socket.on('room:appearance', (payload, reply) => safely(reply, () => {
      const { appearance } = setAppearanceSchema.parse(payload);
      const room = rooms.setAppearance(sessionFor(socket), appearance); broadcastRoom(room); return { room: rooms.publicState(room) };
    }));
    socket.on('room:map', (payload, reply) => safely(reply, () => {
      const { layout } = setMapSchema.parse(payload);
      const room = rooms.setMapLayout(sessionFor(socket), layout); broadcastRoom(room); return { room: rooms.publicState(room) };
    }));
    socket.on('room:mode', (payload, reply) => safely(reply, () => {
      const { mode, preset, friendlyFire } = setModeSchema.parse(payload);
      const room = rooms.setMode(sessionFor(socket), mode, preset, friendlyFire); broadcastRoom(room); return { room: rooms.publicState(room) };
    }));
    socket.on('room:team', (payload, reply) => safely(reply, () => {
      const { slotIndex, team } = setTeamSchema.parse(payload);
      const room = rooms.setTeam(sessionFor(socket), slotIndex, team); broadcastRoom(room); return { room: rooms.publicState(room) };
    }));
    socket.on('room:configure', (payload, reply) => safely(reply, () => {
      const { slotIndex, botKind } = configureSlotSchema.parse(payload);
      const room = rooms.configure(sessionFor(socket), slotIndex, botKind); broadcastRoom(room); return { room: rooms.publicState(room) };
    }));
    socket.on('room:start', (payload, reply) => safely(reply, () => {
      startRoomSchema.parse(payload);
      const selectedSeed = options.seedFactory?.() ?? randomInt(0x100000000);
      if (!Number.isSafeInteger(selectedSeed) || selectedSeed < 0 || selectedSeed > 0xffffffff) throw new Error('Seed serveur invalide.');
      const room = rooms.start(sessionFor(socket), countdownMs);
      broadcastRoom(room);
      if (countdownMs <= 0) begin(room, selectedSeed);
      else countdowns.set(room.id, setTimeout(() => begin(room, selectedSeed), countdownMs));
      return { room: rooms.publicState(room) };
    }));
    socket.on('room:rematch', (payload, reply) => safely(reply, () => {
      emptyPayloadSchema.parse(payload);
      const room = rooms.rematch(sessionFor(socket));
      matches.get(room.id)?.dispose(); matches.delete(room.id);
      broadcastRoom(room); return { room: rooms.publicState(room) };
    }));
    socket.on('room:leave', (payload, reply) => safely(reply, () => {
      emptyPayloadSchema.parse(payload);
      const session = sessionFor(socket); const roomId = session.roomId!;
      const room = rooms.leave(session);
      void socket.leave(roomId); delete socket.data.sessionId; sessions.remove(session.id);
      if (room) broadcastRoom(room);
      else { matches.get(roomId)?.dispose(); matches.delete(roomId); }
      return {};
    }));
    socket.on('player:input', payload => {
      if (!withinRate()) return;
      const parsed = inputPacketSchema.safeParse(payload);
      if (!parsed.success) return;
      try {
        const session = sessionFor(socket);
        if (rooms.forSession(session).status !== 'playing') return;
        sessions.acceptInput(session, parsed.data);
      } catch { /* Invalid or unauthenticated inputs never reach the simulation. */ }
    });
    socket.on('disconnect', () => {
      if (!socket.data.sessionId || !sessions.disconnect(socket.data.sessionId, socket.id)) return;
      const room = rooms.connection(sessions.get(socket.data.sessionId), false);
      if (room) broadcastRoom(room);
    });
  });

  const loop = options.autoTick === false ? null : new GameLoop(() => { for (const roomId of matches.keys()) tickRoom(roomId); }, config.tickRate);
  const janitor = setInterval(cleanup, 60_000);
  loop?.start(); janitor.unref();

  return {
    io, httpServer, rooms, sessions, matches, tickRoom, cleanup,
    async listen(port = 3001, host = '127.0.0.1'): Promise<string> {
      await new Promise<void>((resolveListen, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, host, () => { httpServer.off('error', reject); resolveListen(); });
      });
      const address = httpServer.address();
      if (!address || typeof address === 'string') throw new Error('Adresse serveur indisponible.');
      return `http://${host === '0.0.0.0' ? 'localhost' : host}:${address.port}`;
    },
    async close(): Promise<void> {
      loop?.close(); clearInterval(janitor);
      for (const timer of countdowns.values()) clearTimeout(timer);
      countdowns.clear();
      for (const match of matches.values()) match.dispose();
      await new Promise<void>(resolveClose => io.close(() => resolveClose()));
      matches.clear(); rooms.clear(); sessions.clear();
    },
  };
}

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.webp': 'image/webp', '.map': 'application/json',
};

async function handleHttp(request: IncomingMessage, response: ServerResponse, staticDirectory?: string): Promise<void> {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'same-origin');
  if (request.method !== 'GET' && request.method !== 'HEAD') { response.writeHead(405); response.end(); return; }
  let pathname: string;
  try { pathname = new URL(request.url ?? '/', 'http://localhost').pathname; }
  catch { response.writeHead(400); response.end('URL invalide.'); return; }
  if (pathname === '/health') {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(request.method === 'HEAD' ? undefined : JSON.stringify({ status: 'ok' }));
    return;
  }
  if (!staticDirectory) { response.writeHead(404); response.end('Client disponible via le serveur Vite.'); return; }
  try {
    const root = resolve(staticDirectory);
    const target = resolve(root, `.${decodeURIComponent(pathname)}`);
    if (target !== root && !target.startsWith(`${root}${sep}`)) { response.writeHead(403); response.end(); return; }
    let file = target;
    try { if (!(await stat(file)).isFile()) file = resolve(root, 'index.html'); }
    catch { if (extname(pathname)) throw new Error('Not found'); file = resolve(root, 'index.html'); }
    const body = await readFile(file);
    response.writeHead(200, {
      'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': extname(file) === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch { response.writeHead(404); response.end('Ressource introuvable.'); }
}
