import { createGame, DEFAULT_CONFIG, step, type GameCommand, type GameConfig, type GameState, type PlayerCommands } from '@bomberman/game-core';
import { toPublicSnapshot } from '@bomberman/protocol';
import { HeuristicBot } from '../heuristic/heuristic-bot';
import { drawBots } from '../heuristic/personality';
import type { CommandPolicy } from '../types';

export interface ReplayFrame { tick: number; commands: Record<string, GameCommand> }
export interface MatchReplay {
  engineVersion: '0.1.0';
  seed: number;
  config: GameConfig;
  players: string[];
  matchId: string;
  /** Present for team matches only. */
  teams?: Record<string, number>;
  frames: ReplayFrame[];
}
export interface BenchmarkParticipant { id: string; createPolicy: () => CommandPolicy }
const DEFAULT_IDS = ['bot-a', 'bot-b', 'bot-c', 'bot-d'];
export interface BenchmarkGame {
  seed: number;
  rotation: number;
  spawnOrder: string[];
  ticks: number;
  winnerId: string | null;
  survivalTicks: Record<string, number>;
  bombsPlaced: Record<string, number>;
  cratesDestroyed: number;
  replay: MatchReplay;
}
export interface BenchmarkReport {
  engineVersion: '0.1.0';
  policyTiming: { mode: 'synchronous-headless'; decisionsPerTick: 1; externalModelCalls: number | null; modelCosts: null };
  games: BenchmarkGame[];
  participants: { id: string; games: number; wins: number; draws: number; winRate: number; meanSurvivalTicks: number; bombsPlaced: number }[];
}

/** A deterministic baseline; external asynchronous model latency needs a real-time harness. */
export function runBenchmark(options: {
  seeds?: number[];
  rotations?: number;
  participants?: BenchmarkParticipant[];
  config?: GameConfig;
} = {}): BenchmarkReport {
  const participants = options.participants ?? DEFAULT_IDS.map(id => ({ id, createPolicy: (): CommandPolicy => new HeuristicBot() }));
  const seeds = options.seeds ?? [42];
  const rotations = options.rotations ?? participants.length;
  if (participants.length < 2 || participants.length > 4 || new Set(participants.map(item => item.id)).size !== participants.length) throw new Error('Benchmark needs 2–4 unique participants');
  if (!seeds.length || seeds.some(seed => !Number.isSafeInteger(seed)) || !Number.isInteger(rotations) || rotations < 1 || rotations > participants.length) throw new Error('Invalid benchmark seeds or rotations');
  const config = structuredClone(options.config ?? DEFAULT_CONFIG);
  const games: BenchmarkGame[] = [];
  for (const seed of seeds) {
    for (let rotation = 0; rotation < rotations; rotation++) {
      const ordered = [...participants.slice(rotation), ...participants.slice(0, rotation)];
      const players = ordered.map(item => item.id);
      const matchId = `benchmark-${seed}-${rotation}`;
      let state = createGame(config, seed, players, matchId);
      // Default bots get a line-up derived from the game number only, never from the map seed's secrets.
      const lineUp = drawBots(participants.length, games.length * 7919 + 1);
      const policies = new Map(participants.map((item, index) => [item.id, options.participants ? item.createPolicy() : new HeuristicBot(lineUp[index]!)]));
      const replay: MatchReplay = { engineVersion: '0.1.0', seed, config: structuredClone(config), players, matchId, frames: [] };
      const survivalTicks: Record<string, number> = {};
      const bombsPlaced = Object.fromEntries(players.map(id => [id, 0]));
      let cratesDestroyed = 0;
      while (state.phase === 'playing') {
        const snapshot = toPublicSnapshot(state);
        const commands: Record<string, GameCommand> = {};
        for (const id of [...players].sort()) commands[id] = policies.get(id)!.decide({ tick: state.tick, selfId: id, snapshot: structuredClone(snapshot) });
        replay.frames.push({ tick: state.tick + 1, commands: structuredClone(commands) });
        const result = step(state, commands);
        state = result.state;
        for (const event of result.events) {
          if (event.type === 'player:eliminated') survivalTicks[event.playerId] = event.tick;
          if (event.type === 'bomb:placed') bombsPlaced[event.playerId] = (bombsPlaced[event.playerId] ?? 0) + 1;
          if (event.type === 'crate:destroyed') cratesDestroyed++;
        }
      }
      for (const id of players) survivalTicks[id] ??= state.tick;
      games.push({ seed, rotation, spawnOrder: players, ticks: state.tick, winnerId: state.result?.winnerId ?? null, survivalTicks, bombsPlaced, cratesDestroyed, replay });
    }
  }
  return {
    engineVersion: '0.1.0',
    policyTiming: { mode: 'synchronous-headless', decisionsPerTick: 1, externalModelCalls: options.participants ? null : 0, modelCosts: null },
    games,
    participants: participants.map(({ id }) => {
      const wins = games.filter(game => game.winnerId === id).length;
      return { id, games: games.length, wins, draws: games.filter(game => game.winnerId === null).length,
        winRate: wins / games.length, meanSurvivalTicks: games.reduce((sum, game) => sum + game.survivalTicks[id]!, 0) / games.length,
        bombsPlaced: games.reduce((sum, game) => sum + game.bombsPlaced[id]!, 0) };
    }),
  };
}

/** Replays only the commands actually applied, never invokes a planner or provider. */
export function replayMatch(replay: MatchReplay): GameState {
  if (replay.engineVersion !== '0.1.0') throw new Error('Unsupported replay engine version');
  let state = createGame(replay.config, replay.seed, replay.players, replay.matchId, replay.teams);
  for (const frame of replay.frames) {
    if (frame.tick !== state.tick + 1 || state.phase === 'finished') throw new Error('Replay frames must be contiguous and stop at completion');
    state = step(state, frame.commands as PlayerCommands).state;
  }
  return state;
}
