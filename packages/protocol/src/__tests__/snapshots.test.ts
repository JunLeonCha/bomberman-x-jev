import { describe, expect, it } from 'vitest';
import { createGame, DEFAULT_CONFIG } from '@bomberman/game-core';
import { inputPacketSchema, joinRoomSchema } from '../schemas';
import { toPublicSnapshot } from '../snapshots';

describe('Public visibility boundary', () => {
  it('omits all secrets and copies all mutable visible data', () => {
    const state = createGame(DEFAULT_CONFIG, 1234, ['a', 'b']);
    state.hiddenPowerUps['3:3'] = 'bomb-up';
    state.pendingPowerUps['5:5'] = 'fire-up';
    state.bombs.b = { id: 'b', ownerId: 'a', cell: { x: 1, y: 1 }, placedAtTick: 0, explodeAtTick: 60, blastRange: 2, ownerCanExit: true };
    const snapshot = toPublicSnapshot(state);
    const wire = JSON.stringify(snapshot);
    for (const secret of ['hiddenPowerUps', 'pendingPowerUps', 'seed', 'ownerCanExit', 'collapsePath', 'config']) expect(wire).not.toContain(`"${secret}"`);
    snapshot.map.tiles[1]![1] = 'wall';
    snapshot.players[0]!.position.x = -100;
    snapshot.bombs[0]!.cell.x = 12;
    expect(state.map.tiles[1]![1]).toBe('floor');
    expect(state.players.a!.position.x).toBeGreaterThan(0);
    expect(state.bombs.b!.cell.x).toBe(1);
  });

  it('publishes ships, bombs in the air, teams and the virus without leaking private bookkeeping', () => {
    const state = createGame(DEFAULT_CONFIG, 1234, ['a', 'b', 'c'], 'm', { a: 0, b: 0, c: 1 });
    state.players.a!.virus = true;
    state.players.a!.bonuses.fireUp = 2;
    state.players.a!.immuneUntilTick = 99;
    state.players.b!.alive = false;
    state.players.b!.ghost = { ring: 5_000, hasBomb: false };
    state.lobs.shot = { id: 'shot', ownerId: 'b', from: { x: 5, y: 0 }, aimed: { x: 5, y: 3 }, target: { x: 5, y: 3 }, launchedAtTick: 1, landAtTick: 16, explodeAtTick: 76, blastRange: 2 };
    state.flames['3:3'] = { cell: { x: 3, y: 3 }, expiresAtTick: 20, ownerIds: ['a'] };
    const snapshot = toPublicSnapshot(state);
    expect(snapshot.players.find(player => player.id === 'a')).toMatchObject({ team: 0, virus: true, ghost: null });
    expect(snapshot.players.find(player => player.id === 'b')).toMatchObject({ alive: false, ghost: { ring: 5_000, hasBomb: false } });
    expect(snapshot.lobs).toEqual([state.lobs.shot]);
    expect(snapshot.rules).toEqual({ friendlyFire: true, virus: { speed: 60 }, ghost: { throwDistance: 3, blastRange: 2, flightTicks: 15 } });
    const wire = JSON.stringify(snapshot);
    for (const secret of ['bonuses', 'immuneUntilTick', 'ownerIds']) expect(wire).not.toContain(`"${secret}"`);
    // Copies, not references: a client cannot reach back into the match.
    snapshot.lobs[0]!.target.x = 99;
    expect(state.lobs.shot!.target.x).toBe(5);
  });

  it('validates shape and rejects attempts to specify another player identity', () => {
    expect(inputPacketSchema.safeParse({ seq: 1, direction: 'up', bombPressId: 0, playerId: 'victim' }).success).toBe(false);
    expect(inputPacketSchema.safeParse({ seq: NaN, direction: 'diagonal', bombPressId: -1 }).success).toBe(false);
    expect(joinRoomSchema.parse({ inviteCode: ' abcd23 ', name: ' Ada ' })).toEqual({ inviteCode: 'ABCD23', name: 'Ada' });
  });
});
