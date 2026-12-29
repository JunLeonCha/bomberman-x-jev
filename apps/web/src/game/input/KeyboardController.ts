import type { Direction } from '@bomberman/game-core';
import type { InputPacket } from '@bomberman/protocol';

const directions: Record<string, Direction> = {
  ArrowUp: 'up', KeyW: 'up', KeyZ: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', KeyQ: 'left',
  ArrowRight: 'right', KeyD: 'right',
};

const oppositeOf = (a: Direction, b: Direction): boolean => (a === 'up' && b === 'down') || (a === 'down' && b === 'up') || (a === 'left' && b === 'right') || (a === 'right' && b === 'left');

/** Input intentions only. Server simulation decides whether an action is valid. */
export class KeyboardController {
  private held: string[] = [];
  private bombHeld = false;
  private bombPressId = 0;
  private seq = 0;

  press(code: string): boolean {
    if (code === 'Space') {
      if (!this.bombHeld) this.bombPressId++;
      this.bombHeld = true;
      return true;
    }
    if (!directions[code]) return false;
    if (!this.held.includes(code)) this.held.push(code);
    return true;
  }

  release(code: string): void {
    this.held = this.held.filter((key) => key !== code);
    if (code === 'Space') this.bombHeld = false;
  }

  clear(): void { this.held = []; this.bombHeld = false; }

  /** A new authenticated socket generation restarts the server's input counters. */
  resetConnection(): void {
    this.clear();
    this.seq = 0;
    this.bombPressId = 0;
  }

  packet(): InputPacket {
    const last = this.held.at(-1);
    const direction = last ? directions[last]! : null;
    // The most recent other key on the perpendicular axis: what a diagonal press means beyond the first key.
    const secondary = direction && this.held.slice(0, -1).reverse().map(key => directions[key]!)
      .find(other => other !== direction && !oppositeOf(direction, other)) || null;
    return { seq: ++this.seq, direction, ...(secondary ? { secondary } : {}), bombPressId: this.bombPressId };
  }
}
