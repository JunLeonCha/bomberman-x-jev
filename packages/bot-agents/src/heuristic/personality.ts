import { mulberry32 } from '@bomberman/game-core';

export const ARCHETYPES = ['hunter', 'farmer', 'collector', 'cautious', 'reckless', 'wanderer'] as const;
export type Archetype = typeof ARCHETYPES[number];
export type Mood = 'hunt' | 'farm' | 'loot' | 'roam';

export interface BotPersonality {
  archetype: Archetype;
  /** Multipliers on what the bot wants. */
  hunt: number;
  crates: number;
  loot: number;
  /** Relative chance of each mood; re-rolled every few seconds during a match. */
  moods: Readonly<Record<Mood, number>>;
  /** Chance of actually placing a bomb when a spot is worth it. */
  eagerness: number;
  /** Ticks before reacting to a distant threat. Imminent danger always overrides it. */
  reactionTicks: number;
  /** Ticks of spare time demanded before placing a bomb: low values are daring. */
  escapeMargin: number;
  /** Random noise added to each goal's score, in score points. */
  noise: number;
}

const TEMPLATES: Readonly<Record<Archetype, Omit<BotPersonality, 'archetype'>>> = {
  hunter: { hunt: 2, crates: 0.7, loot: 0.8, moods: { hunt: 6, farm: 2, loot: 1, roam: 1 }, eagerness: 0.95, reactionTicks: 2, escapeMargin: 8, noise: 12 },
  farmer: { hunt: 0.5, crates: 1.6, loot: 1.1, moods: { hunt: 1, farm: 6, loot: 2, roam: 1 }, eagerness: 0.9, reactionTicks: 2, escapeMargin: 10, noise: 14 },
  collector: { hunt: 0.6, crates: 1, loot: 2.2, moods: { hunt: 1, farm: 3, loot: 5, roam: 1 }, eagerness: 0.75, reactionTicks: 3, escapeMargin: 10, noise: 14 },
  cautious: { hunt: 0.5, crates: 1, loot: 1, moods: { hunt: 1, farm: 4, loot: 3, roam: 2 }, eagerness: 0.6, reactionTicks: 0, escapeMargin: 18, noise: 10 },
  reckless: { hunt: 1.6, crates: 1.1, loot: 0.7, moods: { hunt: 5, farm: 3, loot: 1, roam: 1 }, eagerness: 1, reactionTicks: 7, escapeMargin: 4, noise: 24 },
  wanderer: { hunt: 0.8, crates: 0.9, loot: 1, moods: { hunt: 2, farm: 2, loot: 2, roam: 4 }, eagerness: 0.7, reactionTicks: 4, escapeMargin: 10, noise: 32 },
};

/** Same archetype, different individual: every number varies by up to ±20 %. */
export function createPersonality(archetype: Archetype, seed: number): BotPersonality {
  const random = mulberry32(seed);
  const vary = (value: number): number => value * (0.8 + random() * 0.4);
  const template = TEMPLATES[archetype];
  return {
    archetype,
    hunt: vary(template.hunt), crates: vary(template.crates), loot: vary(template.loot), moods: template.moods,
    eagerness: Math.min(1, vary(template.eagerness)), reactionTicks: Math.round(vary(template.reactionTicks)),
    escapeMargin: Math.round(vary(template.escapeMargin)), noise: vary(template.noise),
  };
}

export interface BotDraw { seed: number; personality: BotPersonality }

/**
 * Deals one bot per entry from a shuffled deck, so bots in a match never share a way of thinking
 * and the line-up changes with the seed. This seed must stay separate from the private map seed.
 */
export function drawBots(count: number, seed: number): BotDraw[] {
  const random = mulberry32(seed);
  const deck: Archetype[] = [...ARCHETYPES];
  for (let index = deck.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [deck[index], deck[other]] = [deck[other]!, deck[index]!];
  }
  return Array.from({ length: count }, (_, index) => {
    const botSeed = Math.floor(random() * 0x100000000);
    return { seed: botSeed, personality: createPersonality(deck[index % deck.length]!, botSeed) };
  });
}
