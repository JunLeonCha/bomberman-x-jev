/**
 * The "artificiers": character layers on one 64 × 72 canvas, printed with the recipe of vector.ts.
 *
 * Anatomy contract (why any combination looks right):
 *  - head box x 14..50, y 8..45, centred on x = 32, for EVERY head shape; helmets wrap that box;
 *  - hair stays inside x 18..46, y 4..16, so that every hat covers it or lets it show on purpose;
 *  - eyes centred on (25, 27) and (39, 27), mouth on (32, 37), for EVERY eyes/face option;
 *  - torso x 20..44, y 42..59; shoulders at (21, 46) and (43, 46); wrists at (17.5, 57.5) and (46.5, 57.5);
 *  - legs x 22..42, y 57..67; shoes y 64..71.
 * Layer order, bottom to top: accessory-back, shoes, pants, body, gloves, ears, head, eyes, face, accessory-front, hat.
 */
import type { Swatch } from '../../packages/protocol/src/appearance.ts';
import { DUCK, INK, MUSTARD, OXBLOOD, PAPER, PRUSSIAN, ROSE, VERMILION, dk, filled, flat, lt, mix, print, star, stroked, svg, type Box } from './vector.ts';

const W = 64, H = 72;
const wrap = (body: string): string => svg(W, H, body);
const side = (draw: (m: boolean) => string): string => draw(false) + draw(true);
const mx = (m: boolean) => ({
  X: (x: number): number => (m ? 64 - x : x),
  B: (x: number, y: number, w: number, h: number): Box => ({ x: m ? 64 - x - w : x, y, w, h }),
});
const MUSTARD_DARK = '#a8740a', STEEL = '#a9b3b5';

/* ------------------------------------------------------------------ heads: slightly lopsided on purpose, cut by hand */
const HEAD_SHAPES = [
  `<path d="M32 8.5 C43 8 50 15.5 50 26 C50 37.5 42.5 44.5 32 44.5 C21 44.5 14 37.5 14 26.5 C14 15 21.5 9 32 8.5 Z"/>`,
  `<path d="M21 9.5 C28 8.4 37 8.4 44 9.5 C48 10.2 50 13 50 17 L49.2 34 C49 40.5 44.5 44 39 44.3 L25 44.3 C19.5 44 15 40.5 14.8 34 L14 17 C14 13 16.8 10.2 21 9.5 Z"/>`,
  `<path d="M32 8 C41.5 8 47 15.5 47 25 C47 36.5 40.5 45 32 45 C23.5 45 17 36.5 17 25 C17 15.5 22.5 8 32 8 Z"/>`,
  `<path d="M32 12 C43 11.2 51 18 51 28.5 C51 38 42.5 44.5 32 44.5 C21.5 44.5 13 38 13 28.5 C13 18 21 12.8 32 12 Z"/>`,
  `<path d="M14 24 C14 13.5 21 8 32 8 C43 8 50 13.5 50 24 C50 33.5 43.5 39.5 38.5 42.5 C35.5 44.4 33.8 45.2 32 45.2 C30.2 45.2 28.5 44.4 25.5 42.5 C20.5 39.5 14 33.5 14 24 Z"/>`,
];
/** Each head has its own hairdo: it is what makes a bare head look like somebody rather than an egg. */
const HAIR = [
  flat(`<path d="M24 12.5 C24 7 30 4.4 34.5 6 C31.5 6.6 30.8 8.2 32 9.2 C34.6 7.2 39.4 7.8 40.6 12.2 C36 10.4 29 10.4 24 12.5 Z"/>`, INK, 1),
  flat(`<path d="M19 15 L19.5 7.8 L23.4 10 L25 6 L28.4 9 L31.4 5 L34.4 9 L38 6 L39.8 10 L44 7.8 L45 15 C38 11.6 26 11.6 19 15 Z"/>`, INK, 1),
  flat(`<path d="M20.4 18 C20 10.5 26 6 33 6 C39.6 6 44.4 10 43.8 17 C39.4 14.2 36 12.6 33 10.8 C30 14.4 25.4 16.6 20.4 18 Z"/>`, INK, 1),
  flat(`<path d="M22 16 L20 7.4 L27 11.8 L32 5 L37 11.8 L44 7.4 L42 16 C36 13.4 28 13.4 22 16 Z"/>`, INK, 1),
  flat(`<circle cx="32" cy="7" r="3.6"/>`, INK, 1) + flat(`<path d="M20 15.6 C22 9.8 27 8.2 32 8.2 C37 8.2 42 9.8 44 15.6 C38 12 26 12 20 15.6 Z"/>`, INK, 1),
];
export function head(kind: number, skin: Swatch): string {
  return wrap(print(HEAD_SHAPES[kind]!, { x: 14, y: 8, w: 36, h: 37 }, skin.main, { shade: skin.dark, stroke: 2.6 }) + HAIR[kind]!);
}

/* ------------------------------------------------------------------ ears (index 0 = none) */
export function ears(kind: number, skin: Swatch): string | null {
  const opts = { shade: skin.dark, shift: 1 };
  switch (kind) {
    case 1: return wrap(side(m => { const { X, B } = mx(m); return print(`<path d="M${X(15)} 25 L${X(13)} 4 L${X(30)} 13 Z"/>`, B(13, 4, 17, 21), skin.main, opts) + filled(`<path d="M${X(17.5)} 19 L${X(16.5)} 9.5 L${X(25)} 14 Z"/>`, ROSE); }));
    case 2: return wrap(side(m => { const { X, B } = mx(m); return print(`<circle cx="${X(17)}" cy="13" r="7.5"/>`, B(9.5, 5.5, 15, 15), skin.main, opts) + filled(`<circle cx="${X(17)}" cy="13.5" r="3.6"/>`, skin.dark); }));
    case 3: return wrap(side(m => { const { X, B } = mx(m); return print(`<ellipse cx="${X(22)}" cy="8.5" rx="5" ry="9"/>`, B(17, -0.5, 10, 18), skin.main, opts) + filled(`<ellipse cx="${X(22)}" cy="9.5" rx="2.2" ry="6"/>`, ROSE); }));
    case 4: { const fur = mix(skin.main, VERMILION, 0.5); return wrap(side(m => { const { X, B } = mx(m); return print(`<path d="M${X(14)} 25 L${X(14)} 2 L${X(31)} 13 Z"/>`, B(14, 2, 17, 23), fur, { shift: 1 }) + filled(`<path d="M${X(14.5)} 8 L${X(14.5)} 2.8 L${X(18.4)} 5.2 Z"/>`, INK) + filled(`<path d="M${X(18)} 19 L${X(18)} 9 L${X(25)} 14 Z"/>`, PAPER); })); }
    case 5: return wrap(side(m => { const { X, B } = mx(m); return print(`<path d="M${X(18)} 20 Q${X(10)} 17 ${X(9)} 6 Q${X(16)} 9 ${X(22)} 12 Z"/>`, B(9, 6, 13, 14), PAPER, { shade: '#b49b6a', shift: 1 }); }));
    case 6: return wrap(side(m => {
      const { X } = mx(m);
      const stem = stroked(`<path d="M${X(24)} 11 Q${X(20)} 5 ${X(15)} 3"/>`, INK, 2.2);
      return stem + flat(star(X(14), 3.8, 4, 1.7, 5), m ? MUSTARD : VERMILION, 1.2);
    }));
    case 7: return wrap(side(m => { const { X, B } = mx(m); return print(`<path d="M${X(15)} 25 L${X(2)} 19 Q${X(5)} 31 ${X(16)} 33 Z"/>`, B(2, 19, 14, 14), skin.main, opts) + filled(`<path d="M${X(13)} 26 L${X(6)} 23 Q${X(8)} 29 ${X(14)} 30 Z"/>`, skin.dark); }));
    default: return null;
  }
}

/* ------------------------------------------------------------------ eyes (anchors: (25,27) and (39,27)): solid ink beans first */
const EYE_X = [25, 39] as const;
export function eyes(kind: number): string {
  const both = (draw: (cx: number, left: boolean) => string): string => EYE_X.map((cx, i) => draw(cx, i === 0)).join('');
  const bean = (cx: number, rx = 3.5, ry = 4.8, cy = 27.4): string => filled(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`, INK) + filled(`<ellipse cx="${cx + 1}" cy="${cy - ry * 0.42}" rx="${rx * 0.34}" ry="${ry * 0.3}"/>`, PAPER);
  const white = (cx: number, rx = 4.8, ry = 5.6, cy = 27): string => flat(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`, PAPER, 1.8);
  const brow = (cx: number, left: boolean, dy1: number, dy2: number): string => stroked(`<path d="M${cx - 5} ${20 + (left ? dy1 : dy2)} L${cx + 5} ${20 + (left ? dy2 : dy1)}"/>`, INK, 3.2);
  switch (kind) {
    case 0: return wrap(both(cx => bean(cx)));
    case 1: return wrap(both(cx => white(cx, 5.6, 6.6) + filled(`<circle cx="${cx}" cy="28" r="3.9"/>`, DUCK) + filled(`<circle cx="${cx}" cy="28.2" r="2.1"/>`, INK) + filled(`<circle cx="${cx + 1.4}" cy="26.2" r="1.2"/>`, PAPER)));
    case 2: return wrap(both(cx => bean(cx, 3.6, 4.2, 28.4) + stroked(`<path d="M${cx - 5.4} 25.6 H${cx + 5.4}"/>`, INK, 2.8)));
    case 3: return wrap(both((cx, left) => bean(cx, 3.3, 3.9, 28.6) + brow(cx, left, 0, 4.2)));
    case 4: return wrap(both(cx => stroked(`<path d="M${cx - 4.6} 29.4 Q${cx} 22.2 ${cx + 4.6} 29.4"/>`, INK, 3.4)));
    case 5: return wrap(both(cx => stroked(`<path d="M${cx - 4.6} 26.4 Q${cx} 31.4 ${cx + 4.6} 26.4"/>`, INK, 3.2) + stroked(`<path d="M${cx - 3} 29.8 L${cx - 3.8} 31.4 M${cx + 3} 29.8 L${cx + 3.8} 31.4"/>`, INK, 1.4)));
    case 6: return wrap(both(cx => flat(`<circle cx="${cx}" cy="27" r="5.8"/>`, PAPER, 2) + filled(`<circle cx="${cx}" cy="27.4" r="1.8"/>`, INK)));
    case 7: return wrap(bean(25) + stroked(`<path d="M34.6 27.4 Q39 31.8 43.4 27.4"/>`, INK, 3.2));
    case 8: return wrap(both(cx => flat(star(cx, 27.2, 6.8, 2.9, 5), MUSTARD, 1.6)));
    default: return wrap(both(cx => flat(`<path d="M${cx} 33 C${cx - 8} 27 ${cx - 4} 20.4 ${cx} 24.6 C${cx + 4} 20.4 ${cx + 8} 27 ${cx} 33 Z"/>`, VERMILION, 1.8)));
  }
}

/* ------------------------------------------------------------------ mouths (anchor: (32, 37)) */
const GUM = '#7d1c22';
/** Cheeks are three printed dots, like the flesh tones of old posters. */
const cheeks = (): string => [[18.4, 35.4], [21.4, 37.2], [17.4, 38.2], [45.6, 35.4], [42.6, 37.2], [46.6, 38.2]].map(([x, y]) => filled(`<circle cx="${x}" cy="${y}" r="1.25"/>`, VERMILION)).join('');
export function face(kind: number): string {
  switch (kind) {
    case 0: return wrap(cheeks() + stroked(`<path d="M27 36.4 Q32 41.6 37 36.4"/>`, INK, 2.8));
    case 1: return wrap(cheeks() + flat(`<path d="M25 35 Q32 37 39 35 Q38.5 45 32 45 Q25.5 45 25 35 Z"/>`, GUM, 2.2) + filled(`<path d="M26.4 36 Q32 38 37.6 36 L37.4 39.4 Q32 41 26.6 39.4 Z"/>`, PAPER) + filled(`<ellipse cx="32" cy="43" rx="3.6" ry="1.9"/>`, ROSE));
    case 2: return wrap(stroked(`<path d="M26.5 38 Q32 40 38.6 34.8"/>`, INK, 2.8) + stroked(`<path d="M39.6 33.6 L38.4 36.2"/>`, INK, 1.6));
    case 3: return wrap(stroked(`<path d="M27.5 38.4 H36.5"/>`, INK, 3));
    case 4: return wrap(stroked(`<path d="M27 41 Q32 35.4 37 41"/>`, INK, 2.8) + flat(`<path d="M20.4 31 Q18.6 34 20.4 35.8 Q22.2 34 20.4 31 Z"/>`, '#7cc6dd', 1));
    case 5: return wrap(flat(`<ellipse cx="32" cy="39" rx="6.2" ry="6.6"/>`, GUM, 2.2) + filled(`<ellipse cx="32" cy="42.6" rx="4" ry="2.4"/>`, ROSE));
    case 6: return wrap(cheeks() + stroked(`<path d="M26 36 Q32 41.5 38 36"/>`, INK, 2.8) + flat(`<path d="M29 39 V42.4 Q32 46 35 42.4 V39 Z"/>`, ROSE, 2) + stroked(`<path d="M32 40 V43.4"/>`, VERMILION, 1.2));
    case 7: return wrap(stroked(`<path d="M26 36 Q32 42 38 36"/>`, INK, 2.8) + flat(`<path d="M27.6 37.6 L30.4 40.8 L30.4 37.6 Z"/>`, PAPER, 1.4) + flat(`<path d="M36.4 37.6 L33.6 40.8 L33.6 37.6 Z"/>`, PAPER, 1.4));
    case 8: return wrap(stroked(`<path d="M28 40.8 Q32 42.8 36 40.8"/>`, INK, 2.4) + flat(`<path d="M32 34.6 Q26 31 20 36.4 Q26.8 39.4 32 37 Q37.2 39.4 44 36.4 Q38 31 32 34.6 Z"/>`, INK, 1));
    default: return wrap(stroked(`<path d="M25.6 36 Q28.8 41.4 32 36 Q35.2 41.4 38.4 36"/>`, INK, 2.8) + stroked(`<path d="M9 34 L18 35.6 M9 39.6 L18 38.2 M55 34 L46 35.6 M55 39.6 L46 38.2"/>`, INK, 1.8) + filled(`<path d="M30.2 33 L33.8 33 L32 35.4 Z"/>`, VERMILION));
  }
}

/* ------------------------------------------------------------------ headgear (covers the head box; face stays readable below y 22) */
const dome = (top: number, edge: number): string => `M12 ${edge + 6} Q10 ${top + 2} 32 ${top} Q54 ${top + 2} 52 ${edge + 6} Q51 ${edge} 44 ${edge - 2} Q32 ${edge - 5} 20 ${edge - 2} Q13 ${edge} 12 ${edge + 6} Z`;
export function hat(kind: number): string | null {
  const BROWN = '#8a4f24', OLIVE = '#5f7432', PURPLE = '#6d3f9e';
  switch (kind) {
    case 1: {
      const shell = `<path d="${dome(4, 22)}"/>`;
      const stripe = filled(`<rect x="27" y="0" width="10" height="30"/>`, PAPER) + filled(`<rect x="29.5" y="0" width="5" height="30"/>`, VERMILION);
      const bolt = flat(star(45, 15, 5.8, 2.3, 5), MUSTARD, 1.4);
      return wrap(print(shell, { x: 10, y: 4, w: 44, h: 26 }, PRUSSIAN, { extra: stripe, shade: INK }) + bolt);
    }
    case 2: {
      const flaps = side(m => { const { X, B } = mx(m); return print(`<path d="M${X(14)} 21 Q${X(8)} 24 ${X(9)} 33 Q${X(10)} 38 ${X(15)} 36 L${X(17)} 24 Z"/>`, B(8, 21, 9, 17), BROWN, { shift: 1 }); });
      const cap = print(`<path d="M13 27 Q10 7 32 6 Q54 7 51 27 Q44 17 32 17 Q20 17 13 27 Z"/>`, { x: 10, y: 6, w: 44, h: 21 }, BROWN);
      const strap = filled(`<rect x="12" y="14" width="40" height="4.6"/>`, INK);
      const goggles = side(m => { const { X } = mx(m); return flat(`<circle cx="${X(25)}" cy="15.6" r="6.2"/>`, STEEL, 2.2) + filled(`<circle cx="${X(25)}" cy="15.6" r="3.6"/>`, MUSTARD) + filled(`<path d="M${X(23)} 13.4 L${X(26)} 13.4 L${X(23.4)} 16 Z"/>`, PAPER); });
      return wrap(flaps + cap + strap + goggles);
    }
    case 3: {
      const earsPair = side(m => { const { X, B } = mx(m); return print(`<path d="M${X(14)} 20 L${X(12)} 1 L${X(28)} 10 Z"/>`, B(12, 1, 16, 19), PURPLE, { shift: 1 }) + filled(`<path d="M${X(16.4)} 15 L${X(15.4)} 6.6 L${X(23)} 10.6 Z"/>`, ROSE); });
      return wrap(earsPair + print(`<path d="${dome(7, 22)}"/>`, { x: 10, y: 7, w: 44, h: 23 }, PURPLE) + stroked(`<path d="M18 17 Q32 12 46 17"/>`, lt(PURPLE, 0.55), 2.2));
    }
    case 4: {
      const shell = print(`<path d="M9 25 Q10 5 32 4 Q54 5 55 25 Q32 15 9 25 Z"/>`, { x: 9, y: 4, w: 46, h: 21 }, OLIVE);
      const emblem = flat(star(32, 14.6, 6.4, 2.6, 5), PAPER, 1.2);
      const strap = stroked(`<path d="M13 24 Q9 34 14 37 M51 24 Q55 34 50 37"/>`, INK, 2.4);
      return wrap(strap + shell + emblem);
    }
    case 5: {
      const brim = print(`<rect x="8" y="15.4" width="48" height="5.6" rx="2.8"/>`, { x: 8, y: 15.4, w: 48, h: 5.6 }, dk(MUSTARD, 0.14), { flatInk: true, shift: 1 });
      const shell = print(`<path d="M13 17 Q11 2 32 2 Q53 2 51 17 Z"/>`, { x: 11, y: 2, w: 42, h: 15 }, MUSTARD, { shade: MUSTARD_DARK, extra: filled(`<rect x="28.4" y="0" width="7.2" height="20"/>`, dk(MUSTARD, 0.22)) });
      return wrap(brim + shell);
    }
    case 6: {
      const body = print(`<path d="M13 14 Q12 3 32 3 Q52 3 51 14 Z"/>`, { x: 12, y: 3, w: 40, h: 11 }, DUCK, { extra: [18, 24, 30, 36, 42].map(x => stroked(`<path d="M${x} 3 V14"/>`, dk(DUCK, 0.5), 1.4)).join('') });
      const cuff = print(`<rect x="11" y="12" width="42" height="8.6" rx="4"/>`, { x: 11, y: 12, w: 42, h: 8.6 }, lt(DUCK, 0.55), { flatInk: true, shift: 1 });
      return wrap(body + cuff + flat(`<circle cx="32" cy="3.6" r="3.6"/>`, VERMILION, 2));
    }
    case 7: {
      const crown = print(`<path d="M13 18 Q12 3 32 3 Q52 3 51 18 Z"/>`, { x: 12, y: 3, w: 40, h: 15 }, VERMILION);
      const brim = print(`<path d="M8 17 Q32 11 56 17 Q56 21.6 32 21.8 Q8 21.6 8 17 Z"/>`, { x: 8, y: 11, w: 48, h: 11 }, dk(VERMILION, 0.2), { flatInk: true, shift: 1 });
      return wrap(crown + brim + flat(`<circle cx="32" cy="3.4" r="2.2"/>`, MUSTARD, 1.2));
    }
    case 8: {
      const crown = print(`<rect x="17" y="1" width="30" height="16" rx="2"/>`, { x: 17, y: 1, w: 30, h: 16 }, '#332b33', { shade: INK });
      return wrap(print(`<ellipse cx="32" cy="16.6" rx="26" ry="4.4"/>`, { x: 6, y: 12.2, w: 52, h: 8.8 }, '#332b33', { flatInk: true, shift: 1 }) + crown + filled(`<rect x="17.6" y="10" width="28.8" height="4.2"/>`, VERMILION));
    }
    case 9: {
      const felt = '#a86d33';
      const brim = print(`<path d="M2 11 Q8 18 20 16.4 Q32 17.8 44 16.4 Q56 18 62 11 Q58 21.4 44 20.4 Q32 21.6 20 20.4 Q6 21.4 2 11 Z"/>`, { x: 2, y: 11, w: 60, h: 11 }, felt, { shift: 1, flatInk: true });
      const crown = print(`<path d="M18 17 Q16 3 26 2 Q32 5 38 2 Q48 3 46 17 Z"/>`, { x: 16, y: 2, w: 32, h: 15 }, felt);
      return wrap(brim + crown + filled(`<rect x="17.2" y="10.4" width="29.6" height="4"/>`, INK) + flat(star(32, 12.4, 3.8, 1.5, 5), MUSTARD, 1));
    }
    case 10: {
      const body = print(`<path d="M5 21 Q7 5 20 3 L32 7 L44 3 Q57 5 59 21 Q32 14 5 21 Z"/>`, { x: 5, y: 3, w: 54, h: 18 }, '#332b33', { shade: INK });
      return wrap(body + filled(`<path d="M6 19 Q32 12 58 19 L58 21 Q32 14 6 21 Z"/>`, MUSTARD) + flat(`<ellipse cx="32" cy="10.6" rx="5" ry="4"/>`, PAPER, 1) + filled(`<rect x="29" y="13.4" width="6" height="2.4"/>`, PAPER) + filled(`<circle cx="30" cy="10.4" r="1.2"/>`, INK) + filled(`<circle cx="34" cy="10.4" r="1.2"/>`, INK));
    }
    case 11: {
      return wrap(print(`<path d="M16 22 L14 8 L23 15 L32 5 L41 15 L50 8 L48 22 Z"/>`, { x: 14, y: 5, w: 36, h: 17 }, MUSTARD, { shade: MUSTARD_DARK })
        + filled(`<circle cx="32" cy="15"  r="2.2"/>`, VERMILION) + filled(`<circle cx="23" cy="18.4" r="1.7"/>`, PRUSSIAN) + filled(`<circle cx="41" cy="18.4" r="1.7"/>`, DUCK));
    }
    case 12: {
      const band = print(`<path d="M13 14 Q32 9 51 14 L51 19.6 Q32 14.6 13 19.6 Z"/>`, { x: 13, y: 9, w: 38, h: 10.6 }, VERMILION, { flatInk: true, shift: 1, extra: [20, 28, 36, 44].map(x => filled(`<circle cx="${x}" cy="14.6" r="1.1"/>`, PAPER)).join('') });
      const tails = print(`<path d="M49 15 L60 21 L56 24 L58 29 L50 20 Z"/>`, { x: 49, y: 15, w: 11, h: 14 }, VERMILION, { flatInk: true, shift: 1 });
      return wrap(tails + band);
    }
    default: {
      const horns = side(m => { const { X, B } = mx(m); return print(`<path d="M${X(14)} 20 Q${X(3)} 20 ${X(3)} 6 Q${X(10)} 11 ${X(17)} 12 Z"/>`, B(3, 6, 14, 14), PAPER, { shade: '#b49b6a', shift: 1 }); });
      return wrap(horns + print(`<path d="${dome(6, 22)}"/>`, { x: 10, y: 6, w: 44, h: 24 }, STEEL) + filled(`<rect x="11.4" y="15" width="41.2" height="5.4"/>`, BROWN) + flat(`<path d="M30 20 V30 H34 V20 Z"/>`, STEEL, 1.6));
    }
  }
}

/* ------------------------------------------------------------------ outfits (team color) */
const TORSO = `<path d="M23 42 H41 Q44 42 44 46 V53 Q44 56.5 41 56.5 H23 Q20 56.5 20 53 V46 Q20 42 23 42 Z"/>`;
const TORSO_BOX: Box = { x: 20, y: 42, w: 24, h: 14.5 };
function sleeves(color: string, extra: (m: boolean) => string = () => ''): string {
  return side(m => {
    const { X } = mx(m);
    const shape = `<rect x="${X(21) - 4.8}" y="42.4" width="9.6" height="14" rx="4.8" transform="rotate(${m ? -16 : 16} ${X(21)} 46)"/>`;
    return print(shape, { x: X(21) - 7, y: 42, w: 14, h: 18 }, color, { extra: extra(m), shift: 1 });
  });
}
export function body(kind: number, team: Swatch): string {
  const CLOTH = PAPER, DARK = '#332b33';
  const shade = { shade: team.dark };
  switch (kind) {
    case 0: {
      const detail = filled(`<rect x="31" y="40" width="2" height="22"/>`, PAPER) + flat(star(37.6, 49, 3.8, 1.5, 5), MUSTARD, 1);
      return wrap(sleeves(team.main, m => filled(`<rect x="${mx(m).X(21) - 6}" y="50.4" width="12" height="4.6"/>`, PAPER)) + print(TORSO, TORSO_BOX, team.main, { ...shade, extra: detail }) + print(`<path d="M24 42 L32 45.4 L40 42 L40 40.6 L24 40.6 Z"/>`, { x: 24, y: 40, w: 16, h: 5 }, team.dark, { flatInk: true, shift: 0.6 }));
    }
    case 1: {
      const shirt = '#d9c9a4', LEATHER = '#8a4f24';
      const vest = `<path d="M23 42 L29 42 L29.4 59.5 L23 59.5 Q20 59.5 20 56 V46 Q20 42 23 42 Z M41 42 L35 42 L34.6 59.5 L41 59.5 Q44 59.5 44 56 V46 Q44 42 41 42 Z"/>`;
      return wrap(sleeves(shirt) + print(TORSO, TORSO_BOX, shirt) + print(vest, TORSO_BOX, LEATHER, { shift: 1, extra: [[22, 49], [37, 49], [22, 54], [37, 54]].map(([x, y]) => `<rect x="${x}" y="${y}" width="5" height="4" rx="1" fill="${dk(LEATHER, 0.3)}"/>`).join('') }) + filled(`<rect x="20" y="53.4" width="24" height="2.6"/>`, INK));
    }
    case 2: {
      const panel = flat(`<rect x="26" y="47" width="12" height="8" rx="1"/>`, team.main, 1.4) + filled(`<circle cx="29.4" cy="51" r="1.5"/>`, PAPER) + filled(`<circle cx="34.6" cy="51" r="1.5"/>`, MUSTARD);
      return wrap(sleeves(CLOTH, m => filled(`<rect x="${mx(m).X(21) - 6}" y="50" width="12" height="2.6"/>`, team.main)) + print(TORSO, TORSO_BOX, CLOTH, { shade: '#b49b6a' }) + panel);
    }
    case 3: {
      const collar = filled(`<path d="M25 42 L32 52 L39 42 L36 42 L32 47 L28 42 Z"/>`, PAPER);
      return wrap(sleeves(DARK) + print(TORSO, TORSO_BOX, DARK, { shade: INK }) + collar + print(`<rect x="19.5" y="50.6" width="25" height="5.2" rx="1"/>`, { x: 19.5, y: 50.6, w: 25, h: 5.2 }, team.main, { flatInk: true, shift: 0.8 }));
    }
    case 4: {
      const racing = (m: boolean): string => filled(`<rect x="${mx(m).X(21) - 6}" y="46" width="12" height="2.4"/>`, PAPER) + filled(`<rect x="${mx(m).X(21) - 6}" y="50" width="12" height="2.4"/>`, PAPER);
      return wrap(sleeves(team.main, racing) + print(TORSO, TORSO_BOX, team.main, { ...shade, extra: filled(`<path d="M20 50 L44 44 L44 48 L20 54 Z"/>`, PAPER) + filled(`<rect x="31.4" y="42" width="1.8" height="15"/>`, team.dark) }));
    }
    case 5: {
      const hood = print(`<ellipse cx="32" cy="44.6" rx="12" ry="5.6"/>`, { x: 20, y: 39, w: 24, h: 11 }, team.dark, { flatInk: true, shift: 0.8 });
      const pocket = flat(`<path d="M25 50 H39 L40 55 H24 Z"/>`, team.dark, 1.4);
      const strings = stroked(`<path d="M29 46 V51 M35 46 V51"/>`, PAPER, 1.6);
      return wrap(sleeves(team.main) + print(TORSO, TORSO_BOX, team.main, shade) + pocket + hood + strings);
    }
    case 6: {
      const lapels = filled(`<path d="M24 42 L31 54 L31 42 Z M40 42 L33 54 L33 42 Z"/>`, team.main);
      const pen = flat(`<rect x="36" y="51" width="5" height="5" rx="0.6"/>`, PAPER, 1.2) + stroked(`<path d="M38.4 49.6 V52"/>`, VERMILION, 1.6);
      return wrap(sleeves(CLOTH) + print(TORSO, TORSO_BOX, CLOTH, { shade: '#b49b6a' }) + lapels + stroked(`<path d="M32 42 V56"/>`, INK, 1.2) + pen);
    }
    default: {
      const stripes = (x: number, w: number): string => [44, 48.6, 53.2, 57.8].map(y => `<rect x="${x}" y="${y}" width="${w}" height="2.4" fill="${team.main}"/>`).join('');
      return wrap(sleeves(CLOTH, m => stripes(mx(m).X(21) - 8, 16)) + print(TORSO, TORSO_BOX, CLOTH, { flatInk: true, extra: stripes(20, 24) }) + filled(`<path d="M26 42 Q32 47 38 42 Z"/>`, team.dark));
    }
  }
}

/* ------------------------------------------------------------------ gloves (team color) */
const WRIST = [17.5, 46.5] as const;
export function gloves(kind: number, team: Swatch): string {
  const make = (draw: (cx: number, cy: number) => string): string => wrap(WRIST.map(cx => draw(cx, 57)).join(''));
  const fist = (cx: number, cy: number, r: number, color: string, shade?: string): string => print(`<circle cx="${cx}" cy="${cy}" r="${r}"/>`, { x: cx - r, y: cy - r, w: r * 2, h: r * 2 }, color, { shift: 0.8, shade });
  const cuff = (cx: number, cy: number, color: string): string => flat(`<rect x="${cx - 4.6}" y="${cy - 7}" width="9.2" height="3.6" rx="0.8"/>`, color, 1.6);
  switch (kind) {
    case 0: return make((cx, cy) => fist(cx, cy, 5.4, PAPER, '#b49b6a') + cuff(cx, cy, team.main));
    case 1: return make((cx, cy) => fist(cx, cy + 0.6, 6.6, team.main, team.dark) + cuff(cx, cy - 0.4, PAPER));
    case 2: return make((cx, cy) => fist(cx, cy, 5.3, '#332b33', INK) + stroked(`<path d="M${cx - 4.6} ${cy - 1.4} H${cx + 4.6}"/>`, team.main, 2.4));
    case 3: return make((cx, cy) => fist(cx, cy, 5.4, MUSTARD, MUSTARD_DARK) + cuff(cx, cy, '#8a4f24'));
    case 4: return make((cx, cy) => print(`<rect x="${cx - 5.6}" y="${cy - 5.4}" width="11.2" height="11.2" rx="2"/>`, { x: cx - 5.6, y: cy - 5.4, w: 11.2, h: 11.2 }, STEEL, { shift: 0.8 }) + filled(`<circle cx="${cx - 2.6}" cy="${cy - 2.4}" r="0.9"/>`, INK) + filled(`<circle cx="${cx + 2.6}" cy="${cy - 2.4}" r="0.9"/>`, INK));
    default: return make((cx, cy) => fist(cx, cy, 5.4, '#332b33', INK) + stroked(`<path d="M${cx - 3.4} ${cy + 1.4} H${cx + 3.4}"/>`, team.main, 2.2) + cuff(cx, cy, team.dark));
  }
}

/* ------------------------------------------------------------------ pants (fixed colors) */
export function pants(kind: number): string {
  const colors = [PRUSSIAN, '#5f7432', '#332b33', '#6f6a6a', OXBLOOD, '#b59a5e', '#efe3c8', '#332b33'];
  const base = colors[kind]!;
  const legs = side(m => {
    const { X, B } = mx(m);
    const wide = kind === 7;
    const x = wide ? 20.5 : 22.4;
    const shape = `<rect x="${m ? 64 - x - (wide ? 11.5 : 9.4) : x}" y="54" width="${wide ? 11.5 : 9.4}" height="${wide ? 14 : 12.6}" rx="2"/>`;
    const extra = kind === 4 ? filled(`<rect x="${X(26.2) - 0.8}" y="54" width="1.6" height="14" />`, PAPER)
      : kind === 5 ? flat(`<rect x="${m ? 64 - 31 : 22.8}" y="59.6" width="8.2" height="4.4" rx="0.6"/>`, dk(base, 0.25), 1.2)
        : kind === 2 ? filled(`<rect x="${X(24) - 0.9}" y="54" width="1.8" height="14"/>`, VERMILION) : '';
    return print(shape, B(x, 54, wide ? 11.5 : 9.4, 14), base, { extra, shift: 1 });
  });
  const cuffs = kind === 1 ? filled(`<rect x="22.4" y="63.6" width="9.4" height="2.4"/>`, INK) + filled(`<rect x="32.2" y="63.6" width="9.4" height="2.4"/>`, INK) : '';
  return wrap(legs + cuffs);
}

/* ------------------------------------------------------------------ shoes (team color) */
export function shoes(kind: number, team: Swatch): string {
  const make = (base: string, sole: string, accent: string, tall = 0): string => wrap(side(m => {
    const { X, B } = mx(m);
    const x = 18.4;
    const shape = `<path d="M${X(x + 3)} ${63.4 - tall} H${X(x + 13.4)} V68 Q${X(x + 15)} 68.4 ${X(x + 15)} 70 Q${X(x + 15)} 71.6 ${X(x + 13)} 71.6 H${X(x + 2)} Q${X(x - 0.4)} 71.6 ${X(x - 0.4)} 69.6 Q${X(x - 0.4)} 67.4 ${X(x + 3)} 66 Z"/>`;
    return print(shape, B(x - 0.4, 63.4 - tall, 15.4, 8.2 + tall), base, { flatInk: true, shift: 0.6, extra: filled(`<rect x="${m ? 64 - 34 : x - 1}" y="69.4" width="16" height="3" />`, sole) + filled(`<rect x="${m ? 64 - 31 : x + 2}" y="${63.4 - tall}" width="10" height="2.4"/>`, accent) });
  }));
  switch (kind) {
    case 0: return make(PAPER, '#b49b6a', team.main);
    case 1: return make('#8a4f24', INK, '#5e3416', 2);
    case 2: return make('#332b33', INK, team.main, 2);
    case 3: return make('#b98a4e', '#5e3416', '#8a4f24', 1);
    case 4: return make(team.main, team.dark, team.light);
    default: return make(team.light, team.main, team.dark, 2);
  }
}

/* ------------------------------------------------------------------ accessories */
export function accessoryBack(kind: number): string | null {
  switch (kind) {
    case 3: return wrap(print(`<path d="M22 44 L9 70 Q32 74 55 70 L42 44 Z"/>`, { x: 9, y: 44, w: 46, h: 28 }, VERMILION, { extra: stroked(`<path d="M20 52 L15 68 M44 52 L49 68"/>`, dk(VERMILION, 0.4), 1.6) }));
    case 4: return wrap(side(m => { const { X, B } = mx(m); return print(`<path d="M${X(21)} 48 Q${X(8)} 28 ${X(0)} 34 Q${X(1)} 46 ${X(7)} 52 Q${X(4)} 60 ${X(12)} 64 Q${X(14)} 60 ${X(22)} 58 Z"/>`, B(0, 28, 22, 36), PAPER, { shade: '#b49b6a', extra: stroked(`<path d="M${X(18)} 50 Q${X(8)} 40 ${X(3)} 40 M${X(18)} 54 Q${X(9)} 50 ${X(6)} 50"/>`, '#b49b6a', 1.4) }); }));
    case 5: return wrap(print(`<rect x="13" y="42" width="38" height="24" rx="5"/>`, { x: 13, y: 42, w: 38, h: 24 }, '#8a4f24', { extra: filled(`<rect x="13" y="56" width="38" height="6"/>`, '#5e3416') }));
    case 7: return wrap(side(m => { const { X, B } = mx(m); return print(`<rect x="${m ? 64 - 22 : 12}" y="40" width="10" height="26" rx="5"/>`, B(12, 40, 10, 26), STEEL, { shift: 1, extra: filled(`<rect x="${m ? 64 - 22 : 12}" y="46" width="10" height="3" />`, VERMILION) }) + flat(`<path d="M${X(14)} 66 L${X(17)} 72 L${X(20)} 66 Z"/>`, MUSTARD, 1.4); }));
    default: return null;
  }
}
export function accessoryFront(kind: number): string | null {
  switch (kind) {
    case 1: return wrap(side(m => { const { X } = mx(m); return flat(`<circle cx="${X(25)}" cy="27.4" r="6.4"/>`, '#cfe6dd', 2.2) + filled(`<path d="M${X(21.6)} 25 L${X(25)} 23.4 L${X(23.4)} 29 Z"/>`, PAPER); }) + stroked(`<path d="M31.4 27 H32.6 M18.8 25.6 L13 24 M45.2 25.6 L51 24"/>`, INK, 2.2));
    case 2: return wrap(print(`<path d="M19 42 Q32 50 45 42 L46 48 Q32 56 18 48 Z"/>`, { x: 18, y: 42, w: 28, h: 14 }, VERMILION, { flatInk: true, shift: 1, extra: stroked(`<path d="M24 45 L22 52 M30 47 L28 55 M36 47 L38 55 M42 45 L44 52"/>`, MUSTARD, 2) }) + print(`<path d="M38 50 L45 50 L46 66 L39 66 Z"/>`, { x: 38, y: 50, w: 8, h: 16 }, VERMILION, { flatInk: true, shift: 1, extra: filled(`<rect x="38" y="58" width="8" height="2.6"/>`, MUSTARD) }));
    case 6: return wrap(print(`<path d="M32 46 L21 40 L21 52 Z M32 46 L43 40 L43 52 Z"/>`, { x: 21, y: 40, w: 22, h: 12 }, VERMILION, { flatInk: true, shift: 0.8 }) + flat(`<circle cx="32" cy="46" r="3.2"/>`, dk(VERMILION, 0.3), 2));
    case 8: return wrap(stroked(`<path d="M22 44 Q32 62 42 44"/>`, INK, 4.6) + stroked(`<path d="M22 44 Q32 62 42 44"/>`, MUSTARD, 2.4) + print(`<circle cx="32" cy="57.4" r="4.4"/>`, { x: 27.6, y: 53, w: 8.8, h: 8.8 }, MUSTARD, { shade: MUSTARD_DARK, shift: 0.6 }));
    default: return null;
  }
}
