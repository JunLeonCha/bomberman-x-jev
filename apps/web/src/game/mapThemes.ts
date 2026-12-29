import type { MapLayoutId } from '@bomberman/game-core';

/** Colors used by lobby previews; the matching tile art is generated in scripts/generate-assets.ts. */
export const MAP_COLORS: Readonly<Record<MapLayoutId, { floor: string; wall: string; crate: string }>> = {
  classic: { floor: '#f3e6cb', wall: '#1d3a66', crate: '#d9a45e' },
  open: { floor: '#f6dc96', wall: '#8a2f17', crate: '#5fa6a0' },
  chambers: { floor: '#f7d8cb', wall: '#6b1f3a', crate: '#f4b41a' },
  serpent: { floor: '#d3e7d0', wall: '#1d5a47', crate: '#ec8a3d' },
  islands: { floor: '#d2e5ea', wall: '#135a70', crate: '#e9a56b' },
};
