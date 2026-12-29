/** Bombs, flames, tiles and power-ups: the arena is a printed game board, in the same inks as the characters. */
import { DUCK, INK, MUSTARD, OXBLOOD, PAPER, PRUSSIAN, ROSE, VERMILION, WHEAT, dk, filled, flat, halftone, lt, mix, print, star, stroked, svg } from './vector.ts';

/* ---------------------------------------------------------------- bombs (64 × 64, body centred on 32,38) */
const BODY = `<circle cx="32" cy="38" r="21"/>`;
const BODY_BOX = { x: 11, y: 17, w: 42, h: 42 };
interface BombSkin { base: string; shade?: string; extra: string; highlight?: string }
export const BOMB_SKINS: BombSkin[] = [
  /* Classique: a paper label wrapped around the shell, like a real firecracker. */
  { base: PRUSSIAN, shade: INK, highlight: lt(PRUSSIAN, 0.5), extra: filled(`<path d="M10 32 Q32 40 54 32 L54 46 Q32 54 10 46 Z"/>`, PAPER) + stroked(`<path d="M10 34 Q32 42 54 34 M10 44 Q32 52 54 44"/>`, VERMILION, 1.4) + flat(star(32, 42.6, 6.4, 2.6, 5), VERMILION, 1) },
  { base: '#3d1a1c', shade: INK, extra: filled(`<ellipse cx="32" cy="58" rx="20" ry="9"/>`, VERMILION) + stroked(`<path d="M20 30 L26 38 L22 46 M34 24 L38 34 L46 36 M30 46 L36 54 M44 44 L40 50"/>`, VERMILION, 3) + stroked(`<path d="M20 30 L26 38 L22 46 M34 24 L38 34 L46 36 M30 46 L36 54"/>`, MUSTARD, 1.2) },
  { base: '#a5d9dc', shade: '#3f8f9e', highlight: PAPER, extra: filled(`<path d="M22 24 L30 22 L26 32 Z M36 44 L46 40 L42 52 Z M16 40 L24 38 L22 48 Z"/>`, PAPER) + stroked(`<path d="M34 20 L36 28 M44 26 L40 32 M18 32 L26 36"/>`, '#3f8f9e', 1.6) },
  { base: '#332b33', shade: INK, extra: flat(`<rect x="16" y="29" width="32" height="18" rx="1.6"/>`, '#1a1518', 1.8) + stroked(`<path d="M20.5 33.5 H25 V42.5 H20.5 Z M31 33.5 V34.6 M31 41.4 V42.5 M36 33.5 H40.5 V38 H36 V42.5 H40.5"/>`, MUSTARD, 1.9) + filled(`<circle cx="44.6" cy="32.4" r="1.2"/>`, VERMILION) },
  { base: MUSTARD, shade: '#a8740a', highlight: PAPER, extra: stroked(`<path d="M12 42 Q32 52 52 42 M12 34 Q32 44 52 34"/>`, '#a8740a', 1.6) + flat(star(32, 37, 8.4, 3.6, 5), PAPER, 1.6) },
  { base: '#2a2428', shade: INK, extra: flat(`<ellipse cx="32" cy="35.6" rx="10" ry="9.4"/>`, PAPER, 1.6) + flat(`<rect x="26.4" y="42" width="11.2" height="7" rx="1"/>`, PAPER, 1.4)
    + filled(`<ellipse cx="27.6" cy="35.4" rx="3" ry="3.6"/>`, INK) + filled(`<ellipse cx="36.4" cy="35.4" rx="3" ry="3.6"/>`, INK) + filled(`<path d="M32 39 L30.4 42 H33.6 Z"/>`, INK) + stroked(`<path d="M30 45.6 V49 M34 45.6 V49"/>`, INK, 1.2) },
  { base: '#d4cbb6', shade: '#857b68', extra: filled(`<path d="M22 28 L30 26 L29 33 L21 34 Z"/>`, VERMILION) + filled(`<path d="M35 40 L43 38 L44 46 L36 47 Z"/>`, DUCK) + filled(`<path d="M20 42 L27 41 L26 48 L19 49 Z"/>`, MUSTARD) + filled(`<path d="M37 24 L45 26 L43 32 L36 30 Z"/>`, ROSE)
    + stroked(`<path d="M11 38 H53 M32 17 V59 M17 22 Q32 30 47 22 M17 54 Q32 46 47 54 M14 30 Q32 38 50 30 M14 46 Q32 38 50 46"/>`, INK, 1) },
  { base: '#ea7a16', shade: '#9a4b08', extra: stroked(`<path d="M22 20 Q16 38 22 56 M32 17 Q28 38 32 59 M42 20 Q48 38 42 56"/>`, '#9a4b08', 1.8) + filled(`<path d="M21 31 L29 36 L21 38 Z M43 31 L35 36 L43 38 Z"/>`, INK) + filled(`<path d="M22 45 L26 47 L29 45 L32 47 L35 45 L38 47 L42 45 Q40 54 32 54 Q24 54 22 45 Z"/>`, INK) },
];

export function bomb(skin: BombSkin, frame: number): string {
  /* A long curled wick, because it is the star of the show. */
  const wick = 'M33 14 C33 8 39 10 40 6 C40.6 3.6 44 3 45.4 5';
  const fuse = stroked(`<path d="${wick}"/>`, INK, 4.6) + stroked(`<path d="${wick}"/>`, PAPER, 2);
  const cap = print(`<rect x="24.5" y="12.5" width="15" height="8" rx="1.4"/>`, { x: 24.5, y: 12.5, w: 15, h: 8 }, mix(skin.base, INK, 0.25), { flatInk: true, shift: 0.8 });
  const highlight = skin.highlight ? stroked(`<path d="M18.5 32 Q21 24.5 28 22"/>`, skin.highlight, 2.6) : '';
  const spark = [
    flat(star(47, 6, 5.6, 1.9, 6), MUSTARD, 1.2),
    flat(star(47, 6, 7.4, 2.2, 8), VERMILION, 1.2) + flat(star(47, 6, 3.6, 1.4, 4), MUSTARD, 0.8),
    flat(star(47, 6, 6.4, 2, 5, 0.3), MUSTARD, 1.2) + filled(`<circle cx="47" cy="6" r="1.4"/>`, PAPER),
  ][frame]!;
  return svg(64, 64, print(BODY, BODY_BOX, skin.base, { shade: skin.shade, extra: skin.extra, stroke: 2.8 }) + highlight + cap + fuse + spark);
}

/* ---------------------------------------------------------------- flames (64 × 64, mask: up=1 right=2 down=4 left=8) */
/** One tongue of a woodcut flame along the +y axis, from the centre of the tile to past its edge; teeth repeat with the tile so neighbours join. */
function armPoints(half: number, frame: number): [number, number][] {
  const teeth = 4, step = 40 / teeth;
  const left: [number, number][] = [], right: [number, number][] = [];
  for (let i = 0; i <= teeth; i++) {
    const y = i * step - 4;
    const wobble = ((i + frame) % 3) * 1.6;
    left.push([-half - (i % 2 === 0 ? 0 : 3.4 + wobble), y]);
    right.push([half + (i % 2 === 1 ? 0 : 3.4 + wobble), y]);
  }
  return [...left, ...right.reverse()];
}
const turnPoint = ([x, y]: [number, number], dir: number): [number, number] => {
  const [px, py] = dir === 0 ? [x, -y] : dir === 1 ? [y, x] : dir === 2 ? [x, y] : [-y, x];
  return [32 + px, 32 + py];
};
function flameShape(mask: number, half: number, frame: number, burst: number): string {
  /* A straight run of fire has no burst in the middle: only tips, corners and crossings flare out. */
  const straight = mask === 5 || mask === 10;
  let out = straight ? '' : star(32, 32, burst + (frame === 1 ? 2 : 0), burst * 0.68, 8, frame * 0.2);
  for (let dir = 0; dir < 4; dir++) {
    if (!(mask & (1 << dir))) continue;
    const points = armPoints(half, frame).map(point => turnPoint(point, dir));
    out += `<path d="M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L')} Z"/>`;
  }
  return out;
}
export function flame(mask: number, frame: number): string {
  const [outer, middle, core] = [[13, 8.6, 4], [15, 10, 5], [12, 8, 3.6]][frame]!;
  const ring = flameShape(mask, outer!, frame, outer! + 12);
  const screen = halftone(dk(VERMILION, 0.3), 3.4, 1.15);
  /* The key line goes under the fill: the pieces of the flame merge into one silhouette. */
  return svg(64, 64, `<defs>${screen.defs}</defs>` + stroked(ring, INK, 5.4) + filled(ring, VERMILION) + filled(ring, screen.fill)
    + filled(flameShape(mask, middle!, frame + 1, middle! + 8), MUSTARD) + filled(flameShape(mask, core!, frame + 2, core! + 5), PAPER));
}

/* ---------------------------------------------------------------- tiles (64 × 64) */
export type Motif = 'star' | 'sun' | 'lozenge' | 'scale' | 'wave';
export interface Theme { floor: string; floorAlt: string; mark: string; wall: string; stamp: string; crate: string; band: string; motif: Motif }
/** Five print runs of the same board. Floors stay pale so that characters, bombs and flames always read first. */
export const THEMES: Record<string, Theme> = {
  classic: { floor: '#f3e6cb', floorAlt: '#ead9b6', mark: '#c9b083', wall: PRUSSIAN, stamp: MUSTARD, crate: WHEAT, band: VERMILION, motif: 'star' },
  open: { floor: '#f6dc96', floorAlt: '#f0cf7c', mark: '#c79b45', wall: '#8a2f17', stamp: '#f6dc96', crate: '#5fa6a0', band: PRUSSIAN, motif: 'sun' },
  chambers: { floor: '#f7d8cb', floorAlt: '#f1c8b8', mark: '#cf9583', wall: OXBLOOD, stamp: ROSE, crate: MUSTARD, band: OXBLOOD, motif: 'lozenge' },
  serpent: { floor: '#d3e7d0', floorAlt: '#c2dcc1', mark: '#8cb48d', wall: '#1d5a47', stamp: '#d3e7d0', crate: '#ec8a3d', band: INK, motif: 'scale' },
  islands: { floor: '#d2e5ea', floorAlt: '#bfd8df', mark: '#86aeb9', wall: '#135a70', stamp: PAPER, crate: '#e9a56b', band: PRUSSIAN, motif: 'wave' },
};

const stampOf = (motif: Motif, color: string): string => {
  const line = (d: string, width = 2.4): string => stroked(`<path d="${d}"/>`, color, width);
  switch (motif) {
    case 'star': return filled(star(32, 25, 12.5, 5, 5), color);
    case 'sun': return filled(`<circle cx="32" cy="25" r="6.4"/>`, color) + line('M32 11 V14.6 M32 35.4 V39 M18 25 H21.6 M42.4 25 H46 M22 15 L24.6 17.6 M39.4 32.4 L42 35 M42 15 L39.4 17.6 M24.6 32.4 L22 35', 2.8);
    case 'lozenge': return filled(`<path d="M32 12 L45 25 L32 38 L19 25 Z"/>`, color) + filled(`<path d="M32 19 L38 25 L32 31 L26 25 Z"/>`, OXBLOOD);
    case 'scale': return line('M14 23 Q20 13 26 23 Q32 13 38 23 Q44 13 50 23 M20 34 Q26 24 32 34 Q38 24 44 34', 2.6);
    case 'wave': return line('M13 20 Q18.5 14 24 20 T35 20 T46 20 T52 20 M13 31 Q18.5 25 24 31 T35 31 T46 31 T52 31', 2.6);
  }
};

const floorMark = (motif: Motif, color: string): string => {
  const line = (d: string): string => stroked(`<path d="${d}"/>`, color, 1.4);
  switch (motif) {
    case 'star': return filled(star(32, 32, 4.4, 1.6, 4), color);
    case 'sun': return line('M28 28 L30 32 M36 26 L37 30 M32 36 L33.6 39') ;
    case 'lozenge': return filled(`<path d="M32 28 L36 32 L32 36 L28 32 Z"/>`, color);
    case 'scale': return line('M27 33 Q32 26 37 33');
    case 'wave': return line('M25 32 Q28.5 28.4 32 32 T39 32');
  }
};

export function floorTile(theme: Theme, variant: number): string {
  const base = variant ? theme.floorAlt : theme.floor;
  /* Registration ticks in the corners, like the crop marks of a print sheet: they draw the grid without boxing every cell. */
  const ticks = stroked(`<path d="M0 6 V0 H6 M58 0 H64 V6 M64 58 V64 H58 M6 64 H0 V58"/>`, theme.mark, 1.8);
  return svg(64, 64, filled(`<rect width="64" height="64"/>`, base) + ticks + (variant ? '' : floorMark(theme.motif, theme.mark)));
}

export function wallTile(theme: Theme): string {
  const front = dk(theme.wall, 0.45);
  const hatch = Array.from({ length: 9 }, (_, i) => `M${i * 8 - 3} 62 L${i * 8 + 5} 50`).join(' ');
  return svg(64, 64, filled(`<rect x="0.5" y="4" width="63" height="60" rx="1"/>`, INK)
    + filled(`<rect x="2" y="48" width="60" height="14"/>`, front) + stroked(`<path d="${hatch}"/>`, theme.wall, 1.6)
    + filled(`<rect x="2" y="2" width="60" height="46"/>`, PAPER) + filled(`<rect x="3.4" y="3" width="60" height="45.6"/>`, theme.wall)
    + stampOf(theme.motif, mix(theme.stamp, theme.wall, 0.58))
    + stroked(`<rect x="1.4" y="1.4" width="61.2" height="61.2" rx="1"/>`, INK, 2.8) + stroked(`<path d="M2 48.4 H62"/>`, INK, 2.2));
}

/** A crate of fireworks: planks, a colored band and the hazard placard every real crate wears. */
export function crateTile(theme: Theme): string {
  const wood = theme.crate;
  const planks = stroked(`<path d="M4 15 H60 M4 27 H60 M4 39 H60"/>`, dk(wood, 0.34), 1.6);
  const band = filled(`<rect x="4" y="19.6" width="60" height="9"/>`, theme.band);
  const lid = print(`<rect x="4" y="5" width="56" height="42"/>`, { x: 4, y: 5, w: 56, h: 42 }, wood, { stroke: 2.6, extra: planks + band, shift: 1.2 });
  const face = print(`<rect x="4" y="47" width="56" height="13"/>`, { x: 4, y: 47, w: 56, h: 13 }, dk(wood, 0.32), { flatInk: true, stroke: 2.6, shift: 0, extra: stroked(`<path d="M18 47 V60 M46 47 V60"/>`, dk(wood, 0.6), 1.6) });
  const placard = flat(`<path d="M32 12.6 L44 25 L32 37.4 L20 25 Z"/>`, PAPER, 2.2)
    + flat(`<path d="M32 16.6 Q37 23 35.4 26.4 Q37.4 26 37 29 Q36.4 32 32 32 Q27.6 32 27 28.6 Q26.8 25.6 29 23.8 Q29.4 26 30.6 26.2 Q32.4 22 32 16.6 Z"/>`, VERMILION, 1.1);
  return svg(64, 64, filled(`<rect x="7" y="58" width="56" height="5"/>`, INK).replace('/>', ' opacity=".28"/>') + lid + face + placard);
}

/* ---------------------------------------------------------------- power-ups and hazard */
const scallops = (cx: number, cy: number, radius: number, count: number): string => {
  const step = (Math.PI * 2) / count, bump = radius * Math.sin(step / 2) * 1.04;
  const points = Array.from({ length: count + 1 }, (_, i) => {
    const angle = i * step;
    return `${(cx + Math.cos(angle) * radius).toFixed(2)} ${(cy + Math.sin(angle) * radius).toFixed(2)}`;
  });
  return `<path d="M${points[0]} ${points.slice(1).map(p => `A${bump.toFixed(2)} ${bump.toFixed(2)} 0 0 1 ${p}`).join(' ')} Z"/>`;
};
const BOX = { x: 6, y: 6, w: 52, h: 52 };

/** Each item has its own silhouette, so that nobody has to tell them apart by color alone. */
export function powerUp(kind: 'bomb' | 'fire' | 'speed' | 'virus'): string {
  switch (kind) {
    case 'bomb':
      return svg(64, 64, print(scallops(32, 32, 23, 14), BOX, PAPER, { shade: '#b49b6a', stroke: 2.8 })
        + flat(`<circle cx="30" cy="36" r="10.4"/>`, PRUSSIAN, 2.2) + stroked(`<path d="M34 26 Q36 20 41 20"/>`, INK, 3) + flat(star(43, 19, 4.6, 1.7, 5), VERMILION, 1)
        + stroked(`<path d="M24.6 33 Q25.6 29.6 28.6 28.6"/>`, PAPER, 1.8) + stroked(`<path d="M46 35 V43 M42 39 H50"/>`, VERMILION, 3.2));
    case 'fire':
      return svg(64, 64, print(star(32, 32, 28, 19.5, 10), BOX, MUSTARD, { shade: '#a8740a', stroke: 2.8 })
        + flat(`<path d="M32 13 Q41 25 38.4 32 Q42 31 41.4 39 Q40.6 48 32 48 Q23 48 22.6 40 Q22.6 32 28 27.6 Q28 33 31 34 Q34.4 25 32 13 Z"/>`, VERMILION, 2.2)
        + filled(`<path d="M32 33 Q37 38 35.4 43 Q34.4 46 32 46 Q28 46 28 42 Q28 38 32 33 Z"/>`, PAPER));
    case 'speed':
      return svg(64, 64, print(`<path d="M32 5 L59 32 L32 59 L5 32 Z"/>`, BOX, DUCK, { shade: INK, stroke: 2.8 })
        + flat(`<path d="M37 12 L21 35 H30 L26.6 52 L44 28 H34.4 Z"/>`, MUSTARD, 2.2));
    case 'virus': {
      const spikes = [0, 1, 2, 3, 4, 5, 6, 7].map(i => {
        const a = i * Math.PI / 4, x = 32 + Math.cos(a) * 27, y = 32 + Math.sin(a) * 27;
        return stroked(`<path d="M32 32 L${x.toFixed(1)} ${y.toFixed(1)}"/>`, INK, 3.4) + flat(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2"/>`, '#a7cf3f', 1.6);
      }).join('');
      return svg(64, 64, spikes + print(`<circle cx="32" cy="32" r="20.5"/>`, { x: 11.5, y: 11.5, w: 41, h: 41 }, '#a7cf3f', { shade: '#4d6a12', stroke: 2.8 }) + skull());
    }
  }
}

/** The virus: a grinning skull, the one item nobody wants to touch. */
function skull(): string {
  const head = flat(`<path d="M32 16 C23.5 16 19.5 21.6 19.5 28.5 C19.5 33.5 21.5 36.5 25 38.5 L25 44 L39 44 L39 38.5 C42.5 36.5 44.5 33.5 44.5 28.5 C44.5 21.6 40.5 16 32 16 Z"/>`, PAPER, 2);
  const eyes = filled(`<ellipse cx="27" cy="29" rx="3.6" ry="4.2"/>`, INK) + filled(`<ellipse cx="37" cy="29" rx="3.6" ry="4.2"/>`, INK);
  const nose = filled(`<path d="M32 33 L30 37.5 H34 Z"/>`, INK);
  const teeth = stroked(`<path d="M28.5 40 V44 M32 40 V44 M35.5 40 V44"/>`, INK, 1.3);
  return head + eyes + nose + teeth;
}

/**
 * The "ship" of an eliminated player (64 x 64): a plank strapped to two rockets, in the player's color.
 * The character stands on it (drawn by the client with the usual character layers); its top surface is at y = 40.
 */
export function board(team: { main: string; dark: string; light: string }): string {
  const exhaust = [14, 50].map(x => flat(`<path d="M${x - 4} 50 L${x} 62 L${x + 4} 50 Z"/>`, VERMILION, 1.6) + filled(`<path d="M${x - 2} 50 L${x} 57 L${x + 2} 50 Z"/>`, MUSTARD)).join('');
  const rockets = [14, 50].map(x => print(`<rect x="${x - 5.4}" y="44" width="10.8" height="8" rx="1"/>`, { x: x - 5.4, y: 44, w: 10.8, h: 8 }, PAPER, { flatInk: true, shift: 0.6, stroke: 2 })).join('');
  const plank = print(`<rect x="5" y="40" width="54" height="8.6" rx="2"/>`, { x: 5, y: 40, w: 54, h: 8.6 }, team.main, { flatInk: true, shift: 1, stroke: 2.4, extra: stroked(`<path d="M12 44.2 H52"/>`, PAPER, 1.6) });
  return svg(64, 64, exhaust + rockets + plank);
}

/** The next cell of the closing arena: a hazard-striped trapdoor. */
export function hazardTile(): string {
  const stripes = Array.from({ length: 6 }, (_, i) => `<path d="M${i * 22 - 26} 64 L${i * 22 + 6} 0 L${i * 22 + 17} 0 L${i * 22 - 15} 64 Z" fill="${INK}"/>`).join('');
  return svg(64, 64, `<clipPath id="hz"><rect x="3" y="3" width="58" height="58"/></clipPath>` + filled(`<rect x="3" y="3" width="58" height="58"/>`, MUSTARD)
    + `<g clip-path="url(#hz)">${stripes}</g>` + stroked(`<rect x="3" y="3" width="58" height="58"/>`, INK, 3));
}

/* ---------------------------------------------------------------- particles: printed too, never additive light on a paper board */
export const spark = svg(16, 16, `<path d="M8 1 L9.8 6.2 L15 8 L9.8 9.8 L8 15 L6.2 9.8 L1 8 L6.2 6.2 Z" fill="#fff" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/>`);
export const sparkle = svg(32, 32, `<path d="M16 2 L19 13 L30 16 L19 19 L16 30 L13 19 L2 16 L13 13 Z" fill="#fff" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`);

/** Smoke as a stipple: dots that thin out towards the edge. The positions are fixed so that the output stays deterministic. */
export function smoke(): string {
  const dots: string[] = [];
  for (let ring = 0; ring < 6; ring++) {
    const count = 3 + ring * 5, radius = 3 + ring * 5, size = 3.1 - ring * 0.42;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + ring * 0.7;
      dots.push(`<circle cx="${(32 + Math.cos(angle) * radius).toFixed(1)}" cy="${(32 + Math.sin(angle) * radius).toFixed(1)}" r="${size.toFixed(2)}"/>`);
    }
  }
  return svg(64, 64, `<g fill="${INK}">${dots.join('')}</g>`);
}

export const shockwave = svg(128, 128, `<circle cx="64" cy="64" r="58" fill="none" stroke="${INK}" stroke-width="5" stroke-dasharray="14 7"/><circle cx="64" cy="64" r="50" fill="none" stroke="${VERMILION}" stroke-width="4"/>`);
export const puff = svg(48, 48, `<path d="M24 5 C30 3 35 7 36 12 C42 12 46 18 43.6 24 C46.6 30 42 36 36 36 C34 42 27 44.6 22 41 C16.6 44 9.6 40 10 34 C4 32 2 25 6.4 20.6 C5 14 11 9 16.6 11 C18 7.6 20.6 5.6 24 5 Z" fill="#fff" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`);
const ghostDots = halftone('#b49b6a', 3.2, 1);
export const ghost = svg(48, 56, `<defs>${ghostDots.defs}<clipPath id="g"><path d="M6 26 Q6 6 24 6 Q42 6 42 26 L42 50 L35 45 L29 51 L24 46 L19 51 L13 45 L6 50 Z"/></clipPath></defs><path d="M6 26 Q6 6 24 6 Q42 6 42 26 L42 50 L35 45 L29 51 L24 46 L19 51 L13 45 L6 50 Z" fill="${PAPER}"/><g clip-path="url(#g)"><rect x="24" y="4" width="20" height="50" fill="${ghostDots.fill}"/></g><path d="M6 26 Q6 6 24 6 Q42 6 42 26 L42 50 L35 45 L29 51 L24 46 L19 51 L13 45 L6 50 Z" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/><ellipse cx="17" cy="24" rx="3" ry="4" fill="${INK}"/><ellipse cx="31" cy="24" rx="3" ry="4" fill="${INK}"/><ellipse cx="24" cy="35" rx="3" ry="4" fill="${INK}"/>`);
export const debris = (fill: string, path: string): string => svg(16, 16, `<path d="${path}" fill="${fill}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>`);
