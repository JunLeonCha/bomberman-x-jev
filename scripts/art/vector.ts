/**
 * The "imprimerie" recipe, the visual signature of Mèche Courte: everything looks printed on an old firework label.
 *  1. a sheet of paper under each shape, so that a misregistered color leaves a sliver of paper on one side;
 *  2. a flat ink shifted by a fraction of a line (the misregistration), which bleeds slightly over the other side;
 *  3. shading made of a halftone screen in a hard-edged crescent, never a gradient and never a glossy highlight;
 *  4. one key line in warm black on top.
 * Using one recipe for every part is what makes independently drawn layers look like the same print run.
 */
export const INK = '#211b1e';
export const PAPER = '#f6ecd6';

/** The inks of the print shop. Any new art should pick from these before inventing a color. */
export const VERMILION = '#e2401f';
export const MUSTARD = '#f4b41a';
export const PRUSSIAN = '#1d3a66';
export const DUCK = '#0f7a78';
export const ROSE = '#f18aa0';
export const OXBLOOD = '#6b1f3a';
export const WHEAT = '#d9a45e';

export function mix(a: string, b: string, t: number): string {
  const channel = (c: string, i: number): number => Number.parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map(i => Math.round(channel(a, i) * (1 - t) + channel(b, i) * t).toString(16).padStart(2, '0')).join('')}`;
}
export const dk = (color: string, amount = 0.3): string => mix(color, INK, amount);
export const lt = (color: string, amount = 0.4): string => mix(color, PAPER, amount);

let counter = 0;
/** Adds attributes to every self-closing element in a snippet. */
function attrs(markup: string, values: Record<string, string | number>): string {
  const text = Object.entries(values).map(([key, value]) => ` ${key}="${value}"`).join('');
  return markup.replace(/\s*\/>/g, `${text}/>`);
}

/** A 45° halftone screen; `pitch` is the distance between dots in canvas units. */
export function halftone(color: string, pitch = 3.2, radius = 1.1): { defs: string; fill: string } {
  const id = `h${counter++}`;
  return {
    defs: `<pattern id="${id}" width="${pitch}" height="${pitch}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="${pitch / 2}" cy="${pitch / 2}" r="${radius}" fill="${color}"/></pattern>`,
    fill: `url(#${id})`,
  };
}

export interface Box { x: number; y: number; w: number; h: number }
export interface PrintOptions {
  /** Color of the halftone dots; defaults to a darker base. */
  shade?: string;
  /** Key line width in canvas units. */
  stroke?: number;
  /** Extra markup printed inside the shape (stripes, patches): clipped to the silhouette automatically. */
  extra?: string;
  /** Key line color. */
  line?: string;
  /** Misregistration in canvas units; 0 keeps the ink exactly under the line, for very small parts. */
  shift?: number;
  /** Skips the halftone crescent. */
  flatInk?: boolean;
}

/** `shape` is one or more self-closing SVG elements without fill/stroke attributes. */
export function print(shape: string, box: Box, base: string, options: PrintOptions = {}): string {
  const id = `k${counter++}`;
  const { x, y, w, h } = box;
  const shift = options.shift ?? 1.5;
  const screen = halftone(options.shade ?? dk(base, 0.42));
  const crescent = options.flatInk ? '' : `<rect x="${x - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}" fill="${screen.fill}"/><ellipse cx="${x + w * 0.4}" cy="${y + h * 0.38}" rx="${w * 0.7}" ry="${h * 0.68}" fill="${base}"/>`;
  return `<defs>${screen.defs}<clipPath id="${id}">${shape}</clipPath></defs>${attrs(shape, { fill: PAPER })}`
    + `<g transform="translate(${shift} ${shift * 0.8})">${attrs(shape, { fill: base })}<g clip-path="url(#${id})">${crescent}${options.extra ?? ''}</g></g>`
    + attrs(shape, { fill: 'none', stroke: options.line ?? INK, 'stroke-width': options.stroke ?? 2.4, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
}

/** Plain outlined shape with no shading, for small details. */
export function flat(shape: string, fill: string, stroke = 2): string {
  return attrs(shape, { fill, stroke: INK, 'stroke-width': stroke, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
}
export function stroked(shape: string, color: string, width: number): string {
  return attrs(shape, { fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
}
export function filled(shape: string, fill: string): string { return attrs(shape, { fill }); }

/** A star or sunburst as a path; `points` is the number of rays. */
export function star(cx: number, cy: number, outer: number, inner: number, points = 4, turn = 0): string {
  const coords = Array.from({ length: points * 2 }, (_, i) => {
    const radius = i % 2 === 0 ? outer : inner, angle = (Math.PI * i) / points - Math.PI / 2 + turn;
    return `${(cx + Math.cos(angle) * radius).toFixed(2)} ${(cy + Math.sin(angle) * radius).toFixed(2)}`;
  });
  return `<path d="M${coords.join(' L')} Z"/>`;
}

export function svg(width: number, height: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>\n`;
}
