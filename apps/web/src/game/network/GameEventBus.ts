import type { GameEvent } from '@bomberman/game-core';

type Listener = (event: GameEvent) => void;

/** Fan-out of server game events to the Phaser scene, which only uses them for presentation. */
export class GameEventBus {
  private readonly listeners = new Set<Listener>();
  private readonly seen: string[] = [];

  /** Network ids guard against a duplicated delivery after a reconnection. */
  emit(id: string, event: GameEvent): void {
    if (this.seen.includes(id)) return;
    this.seen.push(id);
    if (this.seen.length > 256) this.seen.shift();
    for (const listener of this.listeners) listener(event);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
}
