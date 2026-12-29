import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACCESSORY_BACK, ACCESSORY_FRONT, APPEARANCE_LIMITS, COLOR_PALETTES, SKIN_TONES, assetPath, type Appearance } from '@bomberman/protocol/appearance';
import { MAP_LAYOUT_IDS } from '@bomberman/game-core';
import { characterLayers, characterParts } from './assets';

const root = join(import.meta.dirname, '..', '..', 'public', 'assets');
const base: Appearance = { color: 0, skin: 0, head: 0, ears: 0, eyes: 0, face: 0, hat: 0, body: 0, gloves: 0, pants: 0, shoes: 0, accessory: 0, bomb: 0 };

describe('Generated art matches the appearance catalog', () => {
  it('ships a file for every cosmetic choice and every flame shape', () => {
    const missing: string[] = [];
    const need = (path: string): void => { if (!existsSync(join(root, path))) missing.push(path); };
    for (let skin = 0; skin < SKIN_TONES.length; skin++) {
      for (let head = 0; head < APPEARANCE_LIMITS.head; head++) need(assetPath.head({ ...base, skin, head }));
      for (let ears = 1; ears < APPEARANCE_LIMITS.ears; ears++) need(assetPath.ears({ ...base, skin, ears }));
    }
    for (let color = 0; color < COLOR_PALETTES.length; color++) {
      for (let body = 0; body < APPEARANCE_LIMITS.body; body++) need(assetPath.body({ ...base, color, body }));
      for (let gloves = 0; gloves < APPEARANCE_LIMITS.gloves; gloves++) need(assetPath.gloves({ ...base, color, gloves }));
      for (let shoes = 0; shoes < APPEARANCE_LIMITS.shoes; shoes++) need(assetPath.shoes({ ...base, color, shoes }));
    }
    for (let eyes = 0; eyes < APPEARANCE_LIMITS.eyes; eyes++) need(assetPath.eyes({ ...base, eyes }));
    for (let pants = 0; pants < APPEARANCE_LIMITS.pants; pants++) need(assetPath.pants({ ...base, pants }));
    for (let face = 0; face < APPEARANCE_LIMITS.face; face++) need(assetPath.face({ ...base, face }));
    for (let hat = 1; hat < APPEARANCE_LIMITS.hat; hat++) need(assetPath.hat({ ...base, hat }));
    for (let bomb = 0; bomb < APPEARANCE_LIMITS.bomb; bomb++) for (let frame = 0; frame < 3; frame++) need(assetPath.bomb({ ...base, bomb }, frame));
    for (let mask = 0; mask < 16; mask++) for (let frame = 0; frame < 3; frame++) need(assetPath.flame(mask, frame));
    for (const index of ACCESSORY_BACK) need(assetPath.accessory(index, 'back'));
    for (const index of ACCESSORY_FRONT) need(assetPath.accessory(index, 'front'));
    for (const theme of MAP_LAYOUT_IDS) for (const name of ['floor-0', 'floor-1', 'wall', 'crate'] as const) need(assetPath.tile(theme, name));
    for (let color = 0; color < COLOR_PALETTES.length; color++) need(assetPath.board(color));
    for (const kind of ['bomb-up', 'fire-up', 'speed-up', 'virus'] as const) need(assetPath.powerUp(kind));
    expect(missing).toEqual([]);
  });

  it('lists every file in the manifest and stays a sizeable library', () => {
    const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')) as { files: string[] };
    expect(manifest.files.length).toBeGreaterThanOrEqual(200);
    for (const file of manifest.files) expect(existsSync(join(root, file)), file).toBe(true);
  });

  it('only stacks the hat layer when one is chosen', () => {
    expect(characterLayers(base)).toHaveLength(7);
    expect(characterLayers({ ...base, hat: 4 })).toHaveLength(8);
  });

  it('puts ears between the body and the head, and drops tall ears under a hat', () => {
    const roles = (ears: number, hat: number): string[] => characterParts({ ...base, ears, hat }).map(part => part.role);
    const legs = ['shoes', 'pants', 'body', 'gloves'];
    expect(roles(1, 0)).toEqual([...legs, 'ears', 'head', 'eyes', 'face']);
    expect(roles(1, 4)).toEqual([...legs, 'head', 'eyes', 'face', 'hat']);
    expect(roles(1, 12)).toEqual([...legs, 'ears', 'head', 'eyes', 'face', 'hat']);
    expect(roles(7, 8)).toEqual([...legs, 'ears', 'head', 'eyes', 'face', 'hat']);
  });

  it('stacks accessories behind the body or in front of the face as designed', () => {
    const roles = (accessory: number): string[] => characterParts({ ...base, accessory, hat: 1 }).map(part => part.role);
    const core = ['shoes', 'pants', 'body', 'gloves', 'head', 'eyes', 'face'];
    expect(roles(3)).toEqual(['accessory-back', ...core, 'hat']);
    expect(roles(2)).toEqual([...core, 'accessory-front', 'hat']);
    expect(roles(0)).toEqual([...core, 'hat']);
  });
});
