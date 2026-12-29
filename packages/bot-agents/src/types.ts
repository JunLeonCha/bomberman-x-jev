import type { GameCommand, PublicGameSnapshot } from '@bomberman/game-core';

export interface BotObservation {
  tick: number;
  selfId: string;
  snapshot: PublicGameSnapshot;
}

export interface CommandPolicy {
  decide(observation: BotObservation): GameCommand;
}

export const NEUTRAL_COMMAND: Readonly<GameCommand> = Object.freeze({ direction: null, placeBomb: false });

export function validCommand(value: unknown): value is GameCommand {
  if (!value || typeof value !== 'object') return false;
  const command = value as Record<string, unknown>;
  return (command.direction === null || (typeof command.direction === 'string' && ['up', 'down', 'left', 'right'].includes(command.direction)))
    && typeof command.placeBomb === 'boolean';
}
