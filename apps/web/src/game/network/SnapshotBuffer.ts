import type { PublicGameSnapshot, WorldPosition } from '@bomberman/game-core';

export class SnapshotBuffer {
  private previous: PublicGameSnapshot | null = null;
  private latest: PublicGameSnapshot | null = null;
  private receivedAt = 0;

  push(snapshot: PublicGameSnapshot, now: number): void {
    if (this.latest?.matchId === snapshot.matchId && snapshot.tick <= this.latest.tick) return;
    this.previous = this.latest?.matchId === snapshot.matchId ? this.latest : null;
    this.latest = snapshot;
    this.receivedAt = now;
  }

  current(): PublicGameSnapshot | null { return this.latest; }

  position(playerId: string, now: number): WorldPosition | null {
    const player = this.latest?.players.find((entry) => entry.id === playerId);
    if (!player) return null;
    const before = this.previous?.players.find((entry) => entry.id === playerId);
    if (!before || !this.previous || !this.latest) return player.position;
    const interval = Math.max(1, (this.latest.tick - this.previous.tick) * 1000 / 30);
    const alpha = Math.min(1, Math.max(0, (now - this.receivedAt) / interval));
    return {
      x: before.position.x + (player.position.x - before.position.x) * alpha,
      y: before.position.y + (player.position.y - before.position.y) * alpha,
    };
  }
}
