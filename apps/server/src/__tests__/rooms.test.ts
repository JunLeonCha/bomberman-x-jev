import { describe, expect, it } from 'vitest';
import { RoomManager } from '../rooms/room-manager';
import { SessionManager } from '../sessions/session-manager';

function setup() {
  const sessions = new SessionManager();
  const rooms = new RoomManager(['heuristic']);
  const host = sessions.create('Ada', 'a');
  const guest = sessions.create('Lin', 'b');
  const room = rooms.create(host);
  rooms.join(room.inviteCode, guest);
  return { rooms, sessions, host, guest, room };
}

describe('Private room aggregate', () => {
  it('enforces ownership, readiness, capacity and configured bot availability', () => {
    const { rooms, sessions, host, guest, room } = setup();
    expect(() => rooms.configure(guest, 2, 'heuristic')).toThrow('hôte');
    expect(() => rooms.start(guest, 3_000)).toThrow('hôte');
    expect(() => rooms.configure(host, 1, 'heuristic')).toThrow('humain');
    expect(() => rooms.configure(host, 2, 'unknown' as never)).toThrow('indisponible');
    expect(() => rooms.start(host, 3_000)).toThrow('prêts');
    rooms.configure(host, 2, 'heuristic');
    rooms.configure(host, 3, 'heuristic');
    expect(() => rooms.join(room.inviteCode, sessions.create('Fifth', 'c'))).toThrow('complet');
    rooms.ready(host, true); rooms.ready(guest, true);
    expect(rooms.start(host, 3_000).status).toBe('starting');
    expect(() => rooms.configure(host, 2, null)).toThrow('attente');
    expect(() => rooms.join(room.inviteCode, sessions.create('Late', 'd'))).toThrow('cours');
  });

  it('keeps credentials private and resets readiness for rematch', () => {
    const { rooms, host, guest, room } = setup();
    const serialized = JSON.stringify(rooms.publicState(room));
    expect(serialized).not.toContain(host.id);
    expect(serialized).not.toContain(host.token);
    expect(serialized).not.toContain('sessionId');
    room.status = 'finished'; room.currentMatchId = 'old-match';
    const rematch = rooms.rematch(host);
    expect(rematch.status).toBe('waiting');
    expect(rematch.currentMatchId).toBeNull();
    expect(rematch.slots.filter(slot => slot.kind === 'human').every(slot => !slot.ready)).toBe(true);
    rooms.leave(host);
    expect(rooms.publicState(room).hostPlayerId).toBe(guest.playerId);
  });

  it('keeps every participant color unique and lets only waiting rooms change looks', () => {
    const { rooms, sessions, host, guest, room } = setup();
    type Look = Parameters<RoomManager['setAppearance']>[1];
    const slot = (index: number): { appearance: Look } => rooms.publicState(room).slots[index] as unknown as { appearance: Look };
    const colors = (): number[] => rooms.publicState(room).slots.flatMap(entry => entry.kind === 'empty' ? [] : [entry.appearance.color]);
    expect(new Set(colors()).size).toBe(2);
    rooms.configure(host, 2, 'heuristic');
    rooms.join(room.inviteCode, sessions.create('Third', 'c'));
    expect(new Set(colors()).size).toBe(4);

    const hostLook = slot(0).appearance;
    const guestColor = slot(1).appearance.color;
    expect(() => rooms.setAppearance(host, { ...hostLook, color: guestColor })).toThrow('couleur');
    expect(() => rooms.setAppearance(host, { ...hostLook, head: 99 })).toThrow('invalide');
    const updated = rooms.setAppearance(host, { ...hostLook, head: 4, hat: 3, color: 7 });
    expect(rooms.publicState(updated).slots[0]).toMatchObject({ kind: 'human', appearance: { head: 4, hat: 3, color: 7 } });
    expect(() => rooms.setAppearance(guest, { ...slot(1).appearance, color: 7 })).toThrow('couleur');

    // Re-picking one's own color is not a collision.
    expect(() => rooms.setAppearance(host, { ...hostLook, head: 1, hat: 3, color: 7 })).not.toThrow();
  });

  it('refuses look changes once the room has left the waiting state', () => {
    const { rooms, host, guest, room } = setup();
    const look = (rooms.publicState(room).slots[0] as unknown as { appearance: Parameters<RoomManager['setAppearance']>[1] }).appearance;
    rooms.ready(host, true); rooms.ready(guest, true);
    rooms.start(host, 0);
    expect(() => rooms.setAppearance(host, { ...look, head: 5 })).toThrow('attente');
  });

  it('publishes copies so a public state cannot alter the stored look', () => {
    const { rooms, room } = setup();
    const published = rooms.publicState(room).slots[0] as unknown as { appearance: { head: number } };
    const before = published.appearance.head;
    published.appearance.head = 11;
    expect((rooms.publicState(room).slots[0] as unknown as { appearance: { head: number } }).appearance.head).toBe(before);
  });

  it('lets only the host pick the map, resets readiness and records it for the match', () => {
    const { rooms, host, guest, room } = setup();
    expect(rooms.publicState(room).mapLayout).toBe('random');
    expect(rooms.publicState(room).playedLayout).toBeNull();
    rooms.ready(host, true); rooms.ready(guest, true);
    expect(() => rooms.setMapLayout(guest, 'serpent')).toThrow('hôte');
    expect(() => rooms.setMapLayout(host, 'maze' as never)).toThrow('inconnue');
    rooms.setMapLayout(host, 'serpent');
    expect(rooms.publicState(room).mapLayout).toBe('serpent');
    expect(rooms.publicState(room).slots.every(slot => slot.kind !== 'human' || !slot.ready)).toBe(true);
    rooms.ready(host, true); rooms.ready(guest, true);
    rooms.start(host, 0);
    expect(() => rooms.setMapLayout(host, 'open')).toThrow('attente');
  });

  it('draws a map only when the match is launched, and draws again for each match', () => {
    const picks: ('open' | 'islands' | 'serpent')[] = ['open', 'islands', 'serpent'];
    const sessions = new SessionManager();
    const rooms = new RoomManager(['heuristic'], Date.now, 100, () => picks.shift()!);
    const host = sessions.create('Ada', 'a'); const guest = sessions.create('Lin', 'b');
    const room = rooms.create(host); rooms.join(room.inviteCode, guest);
    expect(rooms.publicState(room)).toMatchObject({ mapLayout: 'random', playedLayout: null });

    rooms.ready(host, true); rooms.ready(guest, true);
    rooms.start(host, 0);
    // Everyone sees the same resolved map, while the room still says it was left to chance.
    expect(rooms.publicState(room)).toMatchObject({ mapLayout: 'random', playedLayout: 'open', status: 'starting' });

    room.status = 'finished';
    rooms.rematch(host);
    expect(rooms.publicState(room).playedLayout).toBeNull();
    rooms.ready(host, true); rooms.ready(guest, true);
    rooms.start(host, 0);
    expect(rooms.publicState(room).playedLayout).toBe('islands');
  });

  it('plays exactly the chosen map without drawing, and goes back to random on request', () => {
    const sessions = new SessionManager();
    const rooms = new RoomManager(['heuristic'], Date.now, 100, () => { throw new Error('must not draw'); });
    const host = sessions.create('Ada', 'a'); const guest = sessions.create('Lin', 'b');
    const room = rooms.create(host); rooms.join(room.inviteCode, guest);
    rooms.setMapLayout(host, 'chambers');
    rooms.ready(host, true); rooms.ready(guest, true);
    rooms.start(host, 0);
    expect(rooms.publicState(room)).toMatchObject({ mapLayout: 'chambers', playedLayout: 'chambers' });
    room.status = 'waiting';
    expect(rooms.setMapLayout(host, 'random').mapLayout).toBe('random');
  });

  it('draws every map with the production picker, never anything outside the known set', () => {
    const sessions = new SessionManager();
    const rooms = new RoomManager(['heuristic']);
    const host = sessions.create('Ada', 'a'); const guest = sessions.create('Lin', 'b');
    const room = rooms.create(host); rooms.join(room.inviteCode, guest);
    const seen = new Set<string>();
    for (let match = 0; match < 120; match++) {
      room.status = 'waiting';
      rooms.ready(host, true); rooms.ready(guest, true);
      rooms.start(host, 0);
      seen.add(rooms.publicState(room).playedLayout!);
    }
    expect([...seen].sort()).toEqual(['chambers', 'classic', 'islands', 'open', 'serpent']);
  });

  it('keeps modes, teams and friendly fire for the host to decide while waiting, and asks everyone to accept them', () => {
    const { rooms, host, guest, room } = setup();
    expect(rooms.publicState(room)).toMatchObject({ mode: 'free', friendlyFire: true });
    rooms.ready(host, true); rooms.ready(guest, true);
    expect(() => rooms.setMode(guest, 'teams', '2v2')).toThrow('hôte');
    expect(() => rooms.setTeam(guest, 0, 1)).toThrow('hôte');
    expect(() => rooms.setTeam(host, 4, 1)).toThrow('invalide');
    const teams = rooms.setMode(host, 'teams', '2v2', false);
    expect(teams).toMatchObject({ mode: 'teams', friendlyFire: false });
    expect(rooms.publicState(teams).slots.map(slot => slot.kind === 'human' ? slot.team : null)).toEqual([0, 1, null, null]);
    expect(rooms.publicState(teams).slots.every(slot => slot.kind !== 'human' || !slot.ready)).toBe(true);
    expect(() => rooms.start(host, 0)).toThrow('prêts');
  });

  it('deals presets in seat order and refuses to start with an empty team', () => {
    const { rooms, host, guest, room } = setup();
    rooms.configure(host, 2, 'heuristic');
    rooms.configure(host, 3, 'heuristic');
    rooms.setMode(host, 'teams', '3v1');
    expect(rooms.publicState(room).slots.map(slot => slot.kind === 'empty' ? null : slot.team)).toEqual([0, 0, 0, 1]);
    rooms.setMode(host, 'teams', '2v2');
    expect(rooms.publicState(room).slots.map(slot => slot.kind === 'empty' ? null : slot.team)).toEqual([0, 0, 1, 1]);
    // A seat keeps its team when a bot is replaced.
    rooms.configure(host, 3, null);
    rooms.configure(host, 3, 'heuristic');
    expect(rooms.publicState(room).slots[3]).toMatchObject({ team: 1 });
    expect(rooms.matchTeams(room)).toEqual(Object.fromEntries(room.slots.map((slot, index) => [(slot as { playerId: string }).playerId, [0, 0, 1, 1][index]])));
    for (const index of [0, 1, 2, 3]) rooms.setTeam(host, index, 0);
    rooms.ready(host, true); rooms.ready(guest, true);
    expect(() => rooms.start(host, 0)).toThrow('équipe');
    rooms.setTeam(host, 3, 1);
    rooms.ready(host, true); rooms.ready(guest, true);
    expect(rooms.start(host, 0).status).toBe('starting');
    expect(() => rooms.setTeam(host, 0, 1)).toThrow('attente');
    expect(() => rooms.setMode(host, 'free')).toThrow('attente');
  });

  it('plays free-for-all without teams and keeps the chosen mode for the rematch', () => {
    const { rooms, host, guest, room } = setup();
    expect(rooms.matchTeams(room)).toBeUndefined();
    rooms.setMode(host, 'teams', '2v2');
    rooms.ready(host, true); rooms.ready(guest, true);
    rooms.start(host, 0);
    room.status = 'finished';
    const again = rooms.rematch(host);
    expect(again).toMatchObject({ mode: 'teams' });
    expect(rooms.matchTeams(again)).toBeDefined();
  });
});
