import type { MapLayoutId } from '@bomberman/game-core';

/** What a room asks for: one specific map, or `random`, drawn again for every match. */
export type MapChoice = MapLayoutId | 'random';
export const DEFAULT_MAP_CHOICE: MapChoice = 'random';

/** Presentation data for the map picker. The wall patterns themselves live in game-core. */
export const MAP_INFO: Readonly<Record<MapChoice, { label: string; description: string }>> = {
  random: { label: 'Aléatoire', description: 'Une carte tirée au sort à chaque manche.' },
  classic: { label: 'Classique', description: 'Piliers réguliers. L’arène originale.' },
  open: { label: 'Plaine', description: 'Peu d’obstacles : ça va vite et ça explose.' },
  chambers: { label: 'Chambres', description: 'Quatre salles reliées par des portes étroites.' },
  serpent: { label: 'Serpent', description: 'Deux longs murs imposent un parcours en S.' },
  islands: { label: 'Îlots', description: 'Blocs isolés pour se cacher et contourner.' },
};
