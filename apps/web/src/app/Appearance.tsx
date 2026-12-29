import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { layoutWalls, MAP_LAYOUT_IDS, type MapLayoutId } from '@bomberman/game-core';
import {
  ACCESSORY_BACK, ACCESSORY_FRONT, ACCESSORY_LABELS, APPEARANCE_LIMITS, BODY_LABELS, BOMB_LABELS, COLOR_PALETTES, EARS_LABELS, EYES_LABELS, FACE_LABELS,
  GLOVES_LABELS, HAT_LABELS, HEAD_LABELS, PANTS_LABELS, SHOES_LABELS, SKIN_TONES, assetPath, earsVisible,
  type Appearance, type Swatch,
} from '@bomberman/protocol/appearance';
import { MAP_INFO, type MapChoice } from '@bomberman/protocol/maps';
import { assetUrl, characterLayers } from '../game/assets';
import { MAP_COLORS } from '../game/mapThemes';

/** Which part of the 64 × 72 canvas a preview zooms on: the head for hats, the legs for shoes, and so on. */
type Crop = 'full' | 'head' | 'torso' | 'legs';
const CROPS: Record<Exclude<Crop, 'full'>, { zoom: number; focusY: number }> = {
  head: { zoom: 1.55, focusY: 0.34 },
  torso: { zoom: 1.7, focusY: 0.66 },
  legs: { zoom: 1.9, focusY: 0.9 },
};

/** Layered preview: every layer shares the same canvas, so stacking them is enough. */
export function CharacterPreview({ appearance, size = 56, crop = 'full', label }: { appearance: Appearance; size?: number; crop?: Crop; label?: string }) {
  const layers = characterLayers(appearance).map(path => <img key={path} src={assetUrl(path)} alt="" draggable={false} />);
  const aria = { role: label ? 'img' : undefined, 'aria-label': label, 'aria-hidden': label ? undefined : true } as const;
  if (crop === 'full') return <span className="character-preview" style={{ width: size, height: size * 72 / 64 }} {...aria}>{layers}</span>;
  const { zoom, focusY } = CROPS[crop];
  const inner = size * zoom, innerHeight = inner * 72 / 64;
  return <span className="character-preview character-crop" style={{ width: size, height: size }} {...aria}>
    <span className="character-preview" style={{ width: inner, height: innerHeight, left: (size - inner) / 2, top: size / 2 - focusY * innerHeight }}>{layers}</span>
  </span>;
}

type Category = 'color' | 'skin' | 'head' | 'ears' | 'eyes' | 'face' | 'hat' | 'body' | 'gloves' | 'pants' | 'shoes' | 'accessory' | 'bomb';
interface CategoryInfo { id: Category; label: string; names: readonly string[]; crop: Crop; swatches?: readonly Swatch[] }
const categories: CategoryInfo[] = [
  { id: 'color', label: 'Couleur', names: COLOR_PALETTES.map(item => item.label), crop: 'torso', swatches: COLOR_PALETTES },
  { id: 'skin', label: 'Teint', names: SKIN_TONES.map(item => item.label), crop: 'head', swatches: SKIN_TONES },
  { id: 'head', label: 'Tête', names: HEAD_LABELS, crop: 'head' },
  { id: 'ears', label: 'Oreilles', names: EARS_LABELS, crop: 'head' },
  { id: 'eyes', label: 'Yeux', names: EYES_LABELS, crop: 'head' },
  { id: 'face', label: 'Bouche', names: FACE_LABELS, crop: 'head' },
  { id: 'hat', label: 'Casque', names: HAT_LABELS, crop: 'head' },
  { id: 'body', label: 'Haut', names: BODY_LABELS, crop: 'torso' },
  { id: 'gloves', label: 'Gants', names: GLOVES_LABELS, crop: 'torso' },
  { id: 'pants', label: 'Pantalon', names: PANTS_LABELS, crop: 'legs' },
  { id: 'shoes', label: 'Chaussures', names: SHOES_LABELS, crop: 'legs' },
  { id: 'accessory', label: 'Accessoire', names: ACCESSORY_LABELS, crop: 'full' },
  { id: 'bomb', label: 'Bombe', names: BOMB_LABELS, crop: 'full' },
];

/** Grouped like the shelves of the workshop: thirteen flat tabs were impossible to scan. */
const shelves: { label: string; ids: Category[] }[] = [
  { label: 'Tête', ids: ['skin', 'head', 'ears', 'eyes', 'face', 'hat'] },
  { label: 'Tenue', ids: ['color', 'body', 'gloves', 'pants', 'shoes'] },
  { label: 'Attirail', ids: ['accessory', 'bomb'] },
];

interface PickerProps {
  appearance: Appearance;
  /** Team colors already used by other participants of the room. */
  takenColors: ReadonlySet<number>;
  onChange: (appearance: Appearance) => void;
}

function AppearancePicker({ appearance, takenColors, onChange }: PickerProps) {
  const [category, setCategory] = useState<Category>('hat');
  const active = categories.find(item => item.id === category)!;

  function option(index: number) {
    const next = { ...appearance, [category]: index } as Appearance;
    // Thumbnails drop unrelated extras so the option being compared stays readable.
    const thumb: Appearance = { ...next, hat: category === 'hat' ? next.hat : 0, accessory: category === 'accessory' ? next.accessory : 0 };
    const selected = appearance[category] === index;
    const disabled = category === 'color' && takenColors.has(index) && !selected;
    const name = active.names[index]!;
    const swatch = active.swatches?.[index];
    return <button key={index} type="button" role="radio" aria-checked={selected} aria-label={disabled ? `${name} (prise)` : name} title={disabled ? `${name} — déjà prise` : name}
      className={`option ${selected ? 'is-selected' : ''}`} disabled={disabled} onClick={() => onChange(next)}>
      {swatch ? <span className="swatch" style={{ '--ink-main': swatch.main, '--ink-dark': swatch.dark } as CSSProperties} />
        : category === 'bomb' ? <img src={assetUrl(assetPath.bomb(next, 0))} alt="" width={60} height={60} draggable={false} />
          : <CharacterPreview appearance={thumb} size={64} crop={active.crop} />}
      <span>{name}</span>
    </button>;
  }

  return <div className="appearance-picker">
    <div role="tablist" aria-label="Catégories" aria-orientation="vertical" className="shelves">
      {shelves.map(shelf => <div key={shelf.label} className="shelf" role="presentation">
        <span className="shelf-name" role="presentation">{shelf.label}</span>
        <div className="shelf-items" role="presentation">{shelf.ids.map(id => <button key={id} type="button" role="tab" aria-selected={id === category} className={id === category ? 'is-active' : ''} onClick={() => setCategory(id)}>{categories.find(item => item.id === id)!.label}</button>)}</div>
      </div>)}
    </div>
    <div className="options" data-scrolls>
      <div role="radiogroup" aria-label={active.label} className={`option-grid grid-${category}`}>{Array.from({ length: APPEARANCE_LIMITS[category] }, (_, index) => option(index))}</div>
      {category === 'ears' && appearance.ears !== 0 && !earsVisible(appearance) && <p className="hint">Ces oreilles sont cachées par le casque actuel. Choisissez « Aucun », une couronne ou un bandeau pour les voir.</p>}
    </div>
  </div>;
}

/** Miniature of a layout's fixed walls; crates are random so they are not drawn. */
export function MapPreview({ layout, width = 104 }: { layout: MapLayoutId; width?: number }) {
  const walls = layoutWalls(layout);
  const colors = MAP_COLORS[layout];
  const cell = width / 13;
  return <svg className="map-preview" width={width} height={cell * 11} viewBox="0 0 13 11" aria-hidden="true" shapeRendering="crispEdges">
    <rect width="13" height="11" fill={colors.floor} />
    {walls.flatMap((row, y) => row.map((wall, x) => wall ? <rect key={`${x}:${y}`} x={x} y={y} width="1" height="1" fill={colors.wall} /> : null))}
    {[[1, 1], [11, 1], [1, 9], [11, 9]].map(([x, y]) => <circle key={`${x}:${y}`} cx={x! + 0.5} cy={y! + 0.5} r="0.42" fill="#e2401f" />)}
  </svg>;
}

interface StudioProps {
  appearance: Appearance;
  takenColors: ReadonlySet<number>;
  onAppearance: (appearance: Appearance) => void;
}

/** Character choices, shown on the left of the lobby or inside a dialog on small screens. */
export function Studio({ appearance, takenColors, onAppearance }: StudioProps) {
  return <div className="studio">
    <div className="stage">
      <div className="stage-figure">
        <CharacterPreview appearance={appearance} size={170} label={`Aperçu de votre personnage : ${HAT_LABELS[appearance.hat]}, ${BODY_LABELS[appearance.body]}, ${SHOES_LABELS[appearance.shoes]}`} />
        <img className="stage-bomb" src={assetUrl(assetPath.bomb(appearance, 1))} alt={`Bombe ${BOMB_LABELS[appearance.bomb]}`} width={64} height={64} />
      </div>
      <button type="button" className="plain stage-shuffle" onClick={() => onAppearance(shuffle(appearance, takenColors))}>Au hasard</button>
    </div>
    <AppearancePicker appearance={appearance} takenColors={takenColors} onChange={onAppearance} />
  </div>;
}

/** The "any of them" tile: a question mark among the colors of every map. */
function RandomPreview({ width }: { width: number }) {
  const height = width * 11 / 13;
  const stripe = width / MAP_LAYOUT_IDS.length;
  return <svg className="map-preview" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
    {MAP_LAYOUT_IDS.map((id, index) => <rect key={id} x={index * stripe} width={stripe + 0.5} height={height} fill={MAP_COLORS[id].wall} />)}
    <text x={width / 2} y={height * 0.74} textAnchor="middle" fontSize={height * 0.78} fontFamily="Shrikhand, serif" fill="#f6ecd6" stroke="#211b1e" strokeWidth="1.5" paintOrder="stroke">?</text>
  </svg>;
}

interface MapProps {
  mapLayout: MapChoice;
  /** The map drawn for the match, once the countdown has started. */
  playedLayout?: MapLayoutId | null;
  isHost: boolean;
  onMap: (layout: MapChoice) => void;
}

/** Always visible: "random" first (the default), then each map. Only the host can change it. */
export function MapPicker({ mapLayout, isHost, onMap }: MapProps) {
  const choices: MapChoice[] = ['random', ...MAP_LAYOUT_IDS];
  return <div className="map-picker">
    <div role="radiogroup" aria-label="Terrain" className="map-row">
      {choices.map(id => <button key={id} type="button" role="radio" aria-checked={id === mapLayout} disabled={!isHost && id !== mapLayout}
        title={`${MAP_INFO[id].label} — ${MAP_INFO[id].description}`} className={`map-chip ${id === mapLayout ? 'is-selected' : ''}`} onClick={() => onMap(id)}>
        {id === 'random' ? <RandomPreview width={84} /> : <MapPreview layout={id} width={84} />}
        <strong>{MAP_INFO[id].label}</strong>
      </button>)}
    </div>
    <p className="map-note"><b>{MAP_INFO[mapLayout].label}.</b> {MAP_INFO[mapLayout].description}{isHost ? '' : ' Choisi par l’hôte.'}</p>
  </div>;
}

export function StudioDialog({ onClose, map, ...studio }: StudioProps & { map: MapProps; onClose: () => void }) {
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); onClose(); return; }
      if (event.key !== 'Tab' || !dialog.current) return;
      const focusable = [...dialog.current.querySelectorAll<HTMLElement>('button:not(:disabled)')];
      if (!focusable.length) return;
      const first = focusable[0]!, last = focusable[focusable.length - 1]!;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', keydown);
    return () => { document.removeEventListener('keydown', keydown); previous?.focus(); };
  }, [onClose]);

  return <div className="dialog-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="label dialog" role="dialog" aria-modal="true" aria-labelledby="appearance-title" ref={dialog}>
      <header><h2 id="appearance-title">L’atelier</h2><button type="button" className="dialog-close" aria-label="Fermer" onClick={onClose}>×</button></header>
      <div className="dialog-content" data-scrolls><Studio {...studio} /><h3>Le terrain</h3><MapPicker {...map} /></div>
    </div>
  </div>;
}

function shuffle(current: Appearance, taken: ReadonlySet<number>): Appearance {
  const pick = (limit: number): number => Math.floor(Math.random() * limit);
  const colors = COLOR_PALETTES.map((_, index) => index).filter(index => !taken.has(index) || index === current.color);
  const accessories = [0, ...ACCESSORY_BACK, ...ACCESSORY_FRONT];
  return {
    color: colors[pick(colors.length)] ?? current.color, skin: pick(APPEARANCE_LIMITS.skin), head: pick(APPEARANCE_LIMITS.head), ears: pick(APPEARANCE_LIMITS.ears),
    eyes: pick(APPEARANCE_LIMITS.eyes), face: pick(APPEARANCE_LIMITS.face), hat: pick(APPEARANCE_LIMITS.hat), body: pick(APPEARANCE_LIMITS.body),
    gloves: pick(APPEARANCE_LIMITS.gloves), pants: pick(APPEARANCE_LIMITS.pants), shoes: pick(APPEARANCE_LIMITS.shoes),
    accessory: accessories[pick(accessories.length)] ?? 0, bomb: pick(APPEARANCE_LIMITS.bomb),
  };
}
