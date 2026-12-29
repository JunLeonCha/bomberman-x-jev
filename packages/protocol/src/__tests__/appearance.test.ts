import { describe, expect, it } from 'vitest';
import { APPEARANCE_LIMITS, COLOR_PALETTES, assetPath, defaultAppearance, earsVisible, isAppearance } from '../appearance';
import { inputPacketSchema, setAppearanceSchema, setMapSchema } from '../schemas';

describe('Cosmetic appearance contract', () => {
  it('accepts only complete, in-range, integer choices', () => {
    for (let seat = 0; seat < 8; seat++) expect(isAppearance(defaultAppearance(seat))).toBe(true);
    const valid = defaultAppearance(0);
    expect(isAppearance({ ...valid, head: APPEARANCE_LIMITS.head })).toBe(false);
    expect(isAppearance({ ...valid, hat: -1 })).toBe(false);
    expect(isAppearance({ ...valid, face: 1.5 })).toBe(false);
    expect(isAppearance({ ...valid, bomb: '1' })).toBe(false);
    expect(isAppearance({ ...valid, accessory: APPEARANCE_LIMITS.accessory })).toBe(false);
    expect(isAppearance({ ...valid, extra: 1 })).toBe(false);
    const { color: _color, ...incomplete } = valid;
    expect(isAppearance(incomplete)).toBe(false);
    expect(isAppearance(null)).toBe(false);
    expect(isAppearance([])).toBe(false);
  });

  it('gives the first four seats distinct colors', () => {
    expect(new Set([0, 1, 2, 3].map(seat => defaultAppearance(seat).color)).size).toBe(4);
  });

  it('has the network schema reject the same values and unknown keys', () => {
    const valid = defaultAppearance(1);
    expect(setAppearanceSchema.safeParse({ appearance: valid }).success).toBe(true);
    expect(setAppearanceSchema.safeParse({ appearance: { ...valid, color: COLOR_PALETTES.length } }).success).toBe(false);
    expect(setAppearanceSchema.safeParse({ appearance: { ...valid, role: 'admin' } }).success).toBe(false);
    expect(setAppearanceSchema.safeParse({ appearance: valid, playerId: 'someone-else' }).success).toBe(false);
  });

  it('fills in fields that older clients or servers did not send, but still rejects bad values', () => {
    const { ears: _ears, accessory: _accessory, skin: _skin, eyes: _eyes, gloves: _gloves, pants: _pants, shoes: _shoes, ...legacy } = defaultAppearance(2);
    const parsed = setAppearanceSchema.parse({ appearance: legacy });
    expect(parsed.appearance).toMatchObject({ ears: 0, accessory: 0, skin: 0, eyes: 0, gloves: 0, pants: 0, shoes: 0 });
    expect(setAppearanceSchema.safeParse({ appearance: { ...legacy, ears: 99 } }).success).toBe(false);
  });

  it('hides ears that would poke through a hat, but keeps light hats and side ears', () => {
    expect(earsVisible({ ears: 0, hat: 0 })).toBe(false);
    expect(earsVisible({ ears: 1, hat: 0 })).toBe(true);
    expect(earsVisible({ ears: 1, hat: 4 })).toBe(false);
    expect(earsVisible({ ears: 3, hat: 12 })).toBe(true);
    expect(earsVisible({ ears: 3, hat: 11 })).toBe(true);
    expect(earsVisible({ ears: 3, hat: 1 })).toBe(false);
    expect(earsVisible({ ears: 7, hat: 8 })).toBe(true);
  });

  it('accepts an optional secondary direction in input packets, and only a real one', () => {
    expect(inputPacketSchema.safeParse({ seq: 1, direction: 'right', bombPressId: 0 }).success).toBe(true);
    expect(inputPacketSchema.safeParse({ seq: 1, direction: 'right', secondary: 'up', bombPressId: 0 }).success).toBe(true);
    expect(inputPacketSchema.safeParse({ seq: 1, direction: null, secondary: null, bombPressId: 0 }).success).toBe(true);
    expect(inputPacketSchema.safeParse({ seq: 1, direction: 'right', secondary: 'diagonal', bombPressId: 0 }).success).toBe(false);
    expect(inputPacketSchema.safeParse({ seq: 1, direction: 'right', secondary: 'up', bombPressId: 0, extra: 1 }).success).toBe(false);
  });

  it('only accepts known map layouts over the network', () => {
    expect(setMapSchema.safeParse({ layout: 'serpent' }).success).toBe(true);
    expect(setMapSchema.safeParse({ layout: 'random' }).success).toBe(true);
    expect(setMapSchema.safeParse({ layout: 'maze' }).success).toBe(false);
    expect(setMapSchema.safeParse({ layout: 'open', seed: 1 }).success).toBe(false);
  });

  it('derives asset paths from the choice only, never from free text', () => {
    const look = { color: 7, skin: 3, head: 3, ears: 5, eyes: 6, face: 9, hat: 11, body: 5, gloves: 2, pants: 6, shoes: 4, accessory: 2, bomb: 4 };
    expect(assetPath.head(look)).toBe('characters/heads/head-03-brown.svg');
    expect(assetPath.body(look)).toBe('characters/bodies/body-05-pink.svg');
    expect(assetPath.face(look)).toBe('characters/faces/face-09.svg');
    expect(assetPath.eyes(look)).toBe('characters/eyes/eyes-06.svg');
    expect(assetPath.gloves(look)).toBe('characters/gloves/gloves-02-pink.svg');
    expect(assetPath.pants(look)).toBe('characters/pants/pants-06.svg');
    expect(assetPath.shoes(look)).toBe('characters/shoes/shoes-04-pink.svg');
    expect(assetPath.hat(look)).toBe('characters/hats/hat-11.svg');
    expect(assetPath.ears(look)).toBe('characters/ears/ears-05-brown.svg');
    expect(assetPath.bomb(look, 2)).toBe('bombs/bomb-04-f2.svg');
    expect(assetPath.flame(15, 1)).toBe('fx/flame-15-f1.svg');
    expect(assetPath.accessory(3, 'back')).toBe('characters/accessories/acc-03-back.svg');
    expect(assetPath.tile('islands', 'wall')).toBe('tiles/islands/wall.svg');
  });
});
