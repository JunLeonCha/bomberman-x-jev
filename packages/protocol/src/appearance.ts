/** Cosmetic choices only: they never influence rules, hitboxes or bot decisions. */
export interface Appearance {
  /** Team color: outfit, gloves and shoes. Unique per room so players can tell each other apart. */
  color: number;
  /** Skin tone of head, ears and neck. */
  skin: number;
  /** Head shape. Every shape shares the same box, so any headgear fits any head. */
  head: number;
  ears: number;
  eyes: number;
  /** Mouth and expression. */
  face: number;
  /** Helmet or hat. */
  hat: number;
  /** Top / outfit. */
  body: number;
  gloves: number;
  pants: number;
  shoes: number;
  accessory: number;
  bomb: number;
}

export interface Swatch { id: string; label: string; main: string; dark: string; light: string }

/** Team colors: the inks of the print shop, see scripts/art/vector.ts. */
export const COLOR_PALETTES: readonly Swatch[] = [
  { id: 'red', label: 'Vermillon', main: '#e2401f', dark: '#8f2410', light: '#f59a83' },
  { id: 'orange', label: 'Orange', main: '#ee8314', dark: '#9a4b08', light: '#f8c07f' },
  { id: 'yellow', label: 'Moutarde', main: '#f4b41a', dark: '#a8740a', light: '#fadc8a' },
  { id: 'green', label: 'Vert', main: '#4c9a3f', dark: '#2a6222', light: '#a8d39b' },
  { id: 'teal', label: 'Canard', main: '#0f8a86', dark: '#0a5552', light: '#7fc9c4' },
  { id: 'blue', label: 'Prusse', main: '#2458ad', dark: '#14315f', light: '#92b1e3' },
  { id: 'violet', label: 'Violet', main: '#7a48b3', dark: '#482670', light: '#c3a5e3' },
  { id: 'pink', label: 'Rose', main: '#ec6a93', dark: '#a33560', light: '#f9b4c8' },
  { id: 'white', label: 'Papier', main: '#f6ecd6', dark: '#b49b6a', light: '#fffaf0' },
  { id: 'black', label: 'Encre', main: '#3a3138', dark: '#211b1e', light: '#857a80' },
] as const;

export const SKIN_TONES: readonly Swatch[] = [
  { id: 'peach', label: 'Pêche', main: '#f8d3ab', dark: '#cf8f5e', light: '#fde9d2' },
  { id: 'sand', label: 'Sable', main: '#edb888', dark: '#bd7c4c', light: '#f9d8b8' },
  { id: 'tan', label: 'Hâlé', main: '#cf9360', dark: '#94592c', light: '#e9bb92' },
  { id: 'brown', label: 'Brun', main: '#9a6240', dark: '#5f3620', light: '#c28d68' },
  { id: 'ebony', label: 'Ébène', main: '#67412d', dark: '#38201a', light: '#8e614a' },
  { id: 'lime', label: 'Gobelin', main: '#a7cf3f', dark: '#5f7f16', light: '#d3e88f' },
  { id: 'sky', label: 'Azur', main: '#79c3d6', dark: '#34798d', light: '#bfe3ec' },
  { id: 'grape', label: 'Mauve', main: '#b18fd8', dark: '#6c4a9b', light: '#dbc8ef' },
] as const;

export const HEAD_LABELS = ['Rond', 'Carré', 'Ovale', 'Large', 'Menton'] as const;
export const EARS_LABELS = ['Aucune', 'Chat', 'Ours', 'Lapin', 'Renard', 'Cornes', 'Antennes', 'Elfe'] as const;
export const EYES_LABELS = ['Normaux', 'Grands', 'Sûrs de moi', 'Fâchés', 'Heureux', 'Endormis', 'Surpris', 'Clin d’œil', 'Étoiles', 'Cœurs'] as const;
export const FACE_LABELS = ['Sourire', 'Grand sourire', 'En coin', 'Neutre', 'Triste', 'Cri', 'Langue', 'Crocs', 'Moustache', 'Chat'] as const;
export const HAT_LABELS = ['Aucun', 'Casque de pilote', 'Casque d’aviateur', 'Casque félin', 'Casque militaire', 'Casque de chantier', 'Bonnet', 'Casquette', 'Haut-de-forme', 'Cow-boy', 'Pirate', 'Couronne', 'Bandeau', 'Viking'] as const;
export const BODY_LABELS = ['Veste de pilote', 'Gilet tactique', 'Combinaison spatiale', 'Kimono', 'Survêtement rétro', 'Sweat à capuche', 'Blouse', 'Marinière'] as const;
export const GLOVES_LABELS = ['Blancs', 'Boxe', 'Tactiques', 'Travail', 'Métal', 'Moto'] as const;
export const PANTS_LABELS = ['Jean', 'Treillis', 'Cuir', 'Costume', 'Jogging', 'Cargo', 'Spatial', 'Kimono'] as const;
export const SHOES_LABELS = ['Baskets', 'Bottes', 'Rangers', 'Bottines', 'Chaussons', 'Montantes'] as const;
export const ACCESSORY_LABELS = ['Aucun', 'Lunettes', 'Écharpe', 'Cape', 'Ailes', 'Sac à dos', 'Nœud papillon', 'Jetpack', 'Chaîne en or'] as const;
export const BOMB_LABELS = ['Classique', 'Lave', 'Glace', 'Numérique', 'Doré', 'Crâne', 'Disco', 'Citrouille'] as const;

/** Accessories are drawn either behind the body (capes, wings) or in front (scarves, glasses). */
export const ACCESSORY_BACK: readonly number[] = [3, 4, 5, 7];
export const ACCESSORY_FRONT: readonly number[] = [1, 2, 6, 8];

/** Ears that rise above the head would poke through most headgear, so those hats hide them. */
export const EARS_ABOVE_HEAD: readonly number[] = [1, 2, 3, 4, 5, 6];
/** Headgear light enough to leave tall ears visible: none, crown, headband. */
export const HATS_KEEPING_EARS: readonly number[] = [0, 11, 12];

export function earsVisible(appearance: Pick<Appearance, 'ears' | 'hat'>): boolean {
  if (appearance.ears === 0) return false;
  return !EARS_ABOVE_HEAD.includes(appearance.ears) || HATS_KEEPING_EARS.includes(appearance.hat);
}

export const APPEARANCE_LIMITS: Readonly<Record<keyof Appearance, number>> = {
  color: COLOR_PALETTES.length, skin: SKIN_TONES.length, head: HEAD_LABELS.length, ears: EARS_LABELS.length, eyes: EYES_LABELS.length,
  face: FACE_LABELS.length, hat: HAT_LABELS.length, body: BODY_LABELS.length, gloves: GLOVES_LABELS.length, pants: PANTS_LABELS.length,
  shoes: SHOES_LABELS.length, accessory: ACCESSORY_LABELS.length, bomb: BOMB_LABELS.length,
};
export const APPEARANCE_KEYS = Object.keys(APPEARANCE_LIMITS) as (keyof Appearance)[];

export function isAppearance(value: unknown): value is Appearance {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length !== APPEARANCE_KEYS.length) return false;
  return APPEARANCE_KEYS.every(key => Number.isInteger(record[key]) && (record[key] as number) >= 0 && (record[key] as number) < APPEARANCE_LIMITS[key]);
}

/** Deterministic starter look for a seat; the team color is the seat index so seats start distinct. */
export function defaultAppearance(seat: number): Appearance {
  const index = Math.abs(Math.trunc(seat));
  return {
    color: index % COLOR_PALETTES.length, skin: (index * 3) % 5, head: index % HEAD_LABELS.length, ears: 0, eyes: (index * 2) % 5, face: index % 3,
    hat: [1, 5, 4, 2][index % 4]!, body: index % BODY_LABELS.length, gloves: index % GLOVES_LABELS.length, pants: index % PANTS_LABELS.length,
    shoes: index % SHOES_LABELS.length, accessory: 0, bomb: index % BOMB_LABELS.length,
  };
}

/** Asset file names; the web client and the asset generator must agree on them. */
const two = (value: number): string => String(value).padStart(2, '0');
const team = (a: Appearance): string => COLOR_PALETTES[a.color]!.id;
const skin = (a: Appearance): string => SKIN_TONES[a.skin]!.id;
export const assetPath = {
  head: (a: Appearance): string => `characters/heads/head-${two(a.head)}-${skin(a)}.svg`,
  ears: (a: Appearance): string => `characters/ears/ears-${two(a.ears)}-${skin(a)}.svg`,
  eyes: (a: Appearance): string => `characters/eyes/eyes-${two(a.eyes)}.svg`,
  face: (a: Appearance): string => `characters/faces/face-${two(a.face)}.svg`,
  hat: (a: Appearance): string => `characters/hats/hat-${two(a.hat)}.svg`,
  body: (a: Appearance): string => `characters/bodies/body-${two(a.body)}-${team(a)}.svg`,
  gloves: (a: Appearance): string => `characters/gloves/gloves-${two(a.gloves)}-${team(a)}.svg`,
  pants: (a: Appearance): string => `characters/pants/pants-${two(a.pants)}.svg`,
  shoes: (a: Appearance): string => `characters/shoes/shoes-${two(a.shoes)}-${team(a)}.svg`,
  accessory: (index: number, side: 'back' | 'front'): string => `characters/accessories/acc-${two(index)}-${side}.svg`,
  bomb: (a: Appearance, frame: number): string => `bombs/bomb-${two(a.bomb)}-f${frame}.svg`,
  flame: (mask: number, frame: number): string => `fx/flame-${two(mask)}-f${frame}.svg`,
  tile: (theme: string, name: 'floor-0' | 'floor-1' | 'wall' | 'crate'): string => `tiles/${theme}/${name}.svg`,
  /** The hoverboard an eliminated player stands on, in their team color. */
  board: (color: number): string => `ships/board-${COLOR_PALETTES[color]!.id}.svg`,
  powerUp: (kind: 'bomb-up' | 'fire-up' | 'speed-up' | 'virus'): string => `tiles/powerup-${{ 'bomb-up': 'bomb', 'fire-up': 'fire', 'speed-up': 'speed', virus: 'virus' }[kind]}.svg`,
} as const;
