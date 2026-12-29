import { createGame, step, type GameCommand, type GameConfig, type GameState, type StepResult } from '@bomberman/game-core';
import { drawBots, HeuristicBot, type MatchReplay } from '@bomberman/bot-agents';
import { toPublicSnapshot } from '@bomberman/protocol';
import type { Room } from '../rooms/room-manager';
import type { SessionManager } from '../sessions/session-manager';

export interface AppliedCommands {
  tick: number;
  commands: Record<string, GameCommand>;
}

/** Application service: gathers all sources through the same domain command contract. */
export class GameSession {
  state: GameState;
  readonly commands: AppliedCommands[] = [];
  private readonly bots = new Map<string, HeuristicBot>();
  private readonly initialPlayers: string[];

  /** `botSeed` must stay independent of `seed`: bots may never learn anything about the private map seed. */
  constructor(readonly room: Room, private readonly teams: Readonly<Record<string, number>> | undefined, config: GameConfig, seed: number, matchId: string, botSeed: number) {
    const participants = room.slots.filter(slot => slot.kind !== 'empty').map(slot => slot.playerId);
    this.initialPlayers = [...participants];
    this.state = createGame(config, seed, participants, matchId, teams);
    const botSlots = room.slots.filter(slot => slot.kind === 'bot');
    const draws = drawBots(botSlots.length, botSeed);
    botSlots.forEach((slot, index) => this.bots.set(slot.playerId, new HeuristicBot({
      fuseTicks: config.bomb.fuseTicks, flameTicks: config.bomb.flameTicks, ...draws[index]!,
    })));
  }

  advance(sessions: SessionManager): StepResult {
    if (this.state.phase === 'finished') return { state: this.state, events: [] };
    const commands: Record<string, GameCommand> = {};
    const snapshot = toPublicSnapshot(this.state);
    for (const slot of this.room.slots) {
      if (slot.kind === 'empty') continue;
      commands[slot.playerId] = slot.kind === 'human'
        ? sessions.command(sessions.get(slot.sessionId))
        : this.bots.get(slot.playerId)!.decide({ tick: this.state.tick, selfId: slot.playerId, snapshot });
    }
    this.commands.push({ tick: this.state.tick + 1, commands: structuredClone(commands) });
    const result = step(this.state, commands);
    this.state = result.state;
    return result;
  }

  dispose(): void { this.bots.clear(); }

  /** Internal artifact: contains the private seed and must never be broadcast to players. */
  exportReplay(): MatchReplay {
    return {
      engineVersion: '0.1.0', seed: this.state.seed, config: structuredClone(this.state.config),
      players: [...this.initialPlayers], matchId: this.state.matchId,
      ...(this.teams ? { teams: { ...this.teams } } : {}),
      frames: structuredClone(this.commands),
    };
  }
}
