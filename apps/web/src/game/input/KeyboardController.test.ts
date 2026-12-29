import { describe, expect, it } from 'vitest';
import { KeyboardController } from './KeyboardController';

describe('intentions clavier', () => {
  it('produit une seule direction et retrouve la touche encore maintenue', () => {
    const input = new KeyboardController();
    input.press('ArrowUp'); input.press('KeyD');
    expect(input.packet().direction).toBe('right');
    input.release('KeyD');
    expect(input.packet().direction).toBe('up');
    input.clear(); expect(input.packet().direction).toBeNull();
  });
  it('un maintien bombe ne répète pas les nouveaux appuis et les séquences progressent', () => {
    const input = new KeyboardController();
    input.press('Space'); input.press('Space');
    expect(input.packet()).toEqual({ seq: 1, direction: null, bombPressId: 1 });
    input.release('Space'); input.press('Space');
    expect(input.packet()).toEqual({ seq: 2, direction: null, bombPressId: 2 });
    input.clear(); expect(input.packet().bombPressId).toBe(2);
  });
  it('une reconnexion démarre des compteurs neufs sans rejouer une ancienne bombe', () => {
    const input = new KeyboardController();
    input.press('Space'); input.press('ArrowUp');
    expect(input.packet()).toEqual({ seq: 1, direction: 'up', bombPressId: 1 });
    input.resetConnection();
    expect(input.packet()).toEqual({ seq: 1, direction: null, bombPressId: 0 });
    input.press('Space');
    expect(input.packet()).toEqual({ seq: 2, direction: null, bombPressId: 1 });
  });
  it('envoie la deuxième touche maintenue pour les diagonales, jamais son opposée', () => {
    const input = new KeyboardController();
    input.press('ArrowUp'); input.press('ArrowRight');
    expect(input.packet()).toMatchObject({ direction: 'right', secondary: 'up' });
    input.release('ArrowRight');
    expect(input.packet().secondary).toBeUndefined();
    expect(input.packet().direction).toBe('up');
    input.press('ArrowDown');
    expect(input.packet()).toMatchObject({ direction: 'down' });
    expect(input.packet().secondary).toBeUndefined();
    input.press('KeyA');
    expect(input.packet()).toMatchObject({ direction: 'left', secondary: 'down' });
    input.clear();
    expect(input.packet().secondary).toBeUndefined();
  });
});
