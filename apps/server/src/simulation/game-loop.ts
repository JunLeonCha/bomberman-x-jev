const EPSILON_MS = 1e-6;

export interface GameLoopOptions {
  now?: () => number;
  maxCatchUpTicks?: number;
}

/** Fixed simulation steps with monotonic time; timers only schedule the next check. */
export class GameLoop {
  private readonly intervalMs: number;
  private readonly maxCatchUpTicks: number;
  private readonly now: () => number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private previousMs = 0;
  private accumulatedMs = 0;

  constructor(private readonly tick: () => void, tickRate: number, options: GameLoopOptions = {}) {
    if (!Number.isFinite(tickRate) || tickRate <= 0) throw new Error('Invalid simulation tick rate');
    this.intervalMs = 1_000 / tickRate;
    this.maxCatchUpTicks = options.maxCatchUpTicks ?? 5;
    if (!Number.isInteger(this.maxCatchUpTicks) || this.maxCatchUpTicks < 1) throw new Error('Invalid catch-up budget');
    this.now = options.now ?? (() => performance.now());
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.previousMs = this.now();
    this.accumulatedMs = 0;
    this.schedule();
  }

  close(): void {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.accumulatedMs = 0;
  }

  private schedule(): void {
    const delay = Math.max(1, Math.ceil(this.intervalMs - this.accumulatedMs - EPSILON_MS));
    this.timer = setTimeout(() => this.pump(), delay);
    this.timer.unref?.();
  }

  private pump(): void {
    this.timer = null;
    if (!this.running) return;
    const currentMs = Math.max(this.previousMs, this.now());
    this.accumulatedMs += currentMs - this.previousMs;
    this.previousMs = currentMs;
    let steps = 0;
    while (this.accumulatedMs + EPSILON_MS >= this.intervalMs && steps < this.maxCatchUpTicks) {
      this.accumulatedMs = Math.max(0, this.accumulatedMs - this.intervalMs);
      steps++;
      this.tick();
      if (!this.running) return;
    }
    // After a long pause, drop excess wall time rather than monopolizing the event loop.
    // The simulation still receives one command set per fixed logical tick.
    if (this.accumulatedMs + EPSILON_MS >= this.intervalMs) {
      const overdueTicks = Math.floor((this.accumulatedMs + EPSILON_MS) / this.intervalMs);
      this.accumulatedMs = Math.max(0, this.accumulatedMs - overdueTicks * this.intervalMs);
    }
    this.schedule();
  }
}
