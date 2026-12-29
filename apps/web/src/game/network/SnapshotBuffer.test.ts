import { describe, expect, it } from 'vitest';
import { createGame, DEFAULT_CONFIG, type PublicGameSnapshot } from '@bomberman/game-core';
import { toPublicSnapshot } from '@bomberman/protocol';
import { SnapshotBuffer } from './SnapshotBuffer';

function snapshot(tick: number, x: number, matchId = 'match'): PublicGameSnapshot {
  const result = toPublicSnapshot(createGame(DEFAULT_CONFIG, 17, ['a', 'b'], matchId));
  result.tick = tick;
  result.players.find(player => player.id === 'a')!.position = { x, y: 1500 };
  return result;
}

describe('buffer de snapshots officiels', () => {
  it('reste vide avant réception et affiche immédiatement le premier état', () => {
    const buffer = new SnapshotBuffer();
    expect(buffer.current()).toBeNull();
    expect(buffer.position('a', 0)).toBeNull();
    buffer.push(snapshot(0, 1500), 0);
    expect(buffer.position('a', 0)).toEqual({ x: 1500, y: 1500 });
    expect(buffer.position('absent', 0)).toBeNull();
  });

  it('interpole sur la durée réelle entre ticks et borne les valeurs sans extrapolation', () => {
    const buffer = new SnapshotBuffer();
    buffer.push(snapshot(0, 1500), 0);
    buffer.push(snapshot(3, 1770), 100);
    expect(buffer.position('a', 100)).toEqual({ x: 1500, y: 1500 });
    expect(buffer.position('a', 150)).toEqual({ x: 1635, y: 1500 });
    expect(buffer.position('a', 200)).toEqual({ x: 1770, y: 1500 });
    expect(buffer.position('a', 9000)).toEqual({ x: 1770, y: 1500 });
    expect(buffer.position('a', 90)).toEqual({ x: 1500, y: 1500 });
  });

  it('ignore les paquets anciens et doublons sans redémarrer une interpolation en cours', () => {
    const buffer = new SnapshotBuffer();
    buffer.push(snapshot(0, 1500), 0);
    buffer.push(snapshot(3, 1770), 100);
    buffer.push(snapshot(2, 9999), 125);
    buffer.push(snapshot(3, 8888), 140);
    expect(buffer.current()?.tick).toBe(3);
    expect(buffer.position('a', 150)).toEqual({ x: 1635, y: 1500 });
  });

  it('accepte une nouvelle manche au tick zéro sans interpoler depuis l’ancienne', () => {
    const buffer = new SnapshotBuffer();
    buffer.push(snapshot(90, 7000, 'old'), 3000);
    buffer.push(snapshot(93, 7270, 'old'), 3100);
    buffer.push(snapshot(0, 1500, 'new'), 3200);
    expect(buffer.current()?.matchId).toBe('new');
    expect(buffer.position('a', 3200)).toEqual({ x: 1500, y: 1500 });
    expect(buffer.position('a', 3250)).toEqual({ x: 1500, y: 1500 });
  });

  it('ne conserve pas une position disparue et affiche les nouveaux joueurs sans origine inventée', () => {
    const buffer = new SnapshotBuffer();
    const first = snapshot(0, 1500);
    first.players = first.players.filter(player => player.id !== 'b');
    buffer.push(first, 0);
    const next = snapshot(3, 1770);
    next.players = next.players.filter(player => player.id !== 'a');
    buffer.push(next, 100);
    expect(buffer.position('a', 100)).toBeNull();
    expect(buffer.position('b', 100)).toEqual(next.players[0]!.position);
  });
});
