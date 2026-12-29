import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameLoop } from '../simulation/game-loop';

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }); });
afterEach(() => { vi.useRealTimers(); });

describe('Monotonic fixed-timestep loop', () => {
  it('runs exactly thirty ticks per second without timer truncation drift', () => {
    const tick = vi.fn();
    const loop = new GameLoop(tick, 30);
    loop.start(); loop.start();
    vi.advanceTimersByTime(1_000);
    expect(tick).toHaveBeenCalledTimes(30);
    vi.advanceTimersByTime(119_000);
    expect(tick).toHaveBeenCalledTimes(3_600);
    loop.close();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('catches up a modest delay and bounds work after a long event-loop pause', () => {
    let monotonic = 0;
    const tick = vi.fn();
    const loop = new GameLoop(tick, 30, { now: () => monotonic, maxCatchUpTicks: 5 });
    loop.start();
    monotonic = 100;
    vi.advanceTimersToNextTimer();
    expect(tick).toHaveBeenCalledTimes(3);
    monotonic = 10_100;
    vi.advanceTimersToNextTimer();
    expect(tick).toHaveBeenCalledTimes(8);
    // The discarded pause cannot force repeated bursts on the next callback.
    monotonic += 34;
    vi.advanceTimersToNextTimer();
    expect(tick).toHaveBeenCalledTimes(9);
    loop.close();
  });

  it('does not tick after close, including when closed from a tick callback', () => {
    let ticks = 0;
    const loop = new GameLoop(() => { ticks++; loop.close(); }, 30);
    loop.start();
    vi.advanceTimersByTime(1_000);
    expect(ticks).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    loop.close();
    vi.advanceTimersByTime(1_000);
    expect(ticks).toBe(1);
  });

  it('ignores a backwards clock sample and can restart without inheriting backlog', () => {
    let monotonic = 500;
    const tick = vi.fn();
    const loop = new GameLoop(tick, 30, { now: () => monotonic });
    loop.start();
    monotonic = 450;
    vi.advanceTimersToNextTimer();
    expect(tick).not.toHaveBeenCalled();
    monotonic = 534;
    vi.advanceTimersToNextTimer();
    expect(tick).toHaveBeenCalledTimes(1);
    loop.close();
    monotonic = 10_000; loop.start();
    monotonic += 34; vi.advanceTimersToNextTimer();
    expect(tick).toHaveBeenCalledTimes(2);
    loop.close();
  });
});
