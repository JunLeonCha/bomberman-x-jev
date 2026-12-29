import type Phaser from 'phaser';

export interface ParticleSpec {
  key: string;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  gravity?: number;
  /** Milliseconds. */
  life: number;
  scaleFrom?: number;
  scaleTo?: number;
  alphaFrom?: number;
  alphaTo?: number;
  spin?: number;
  tint?: number;
  depth?: number;
}

interface Particle extends Required<Pick<ParticleSpec, 'vx' | 'vy' | 'gravity' | 'life' | 'scaleFrom' | 'scaleTo' | 'alphaFrom' | 'alphaTo' | 'spin'>> {
  sprite: Phaser.GameObjects.Image;
  age: number;
}

/** Small sprite-pool particle system: no dependency on Phaser's emitter API. */
export class Particles {
  private readonly active: Particle[] = [];
  private readonly pool: Phaser.GameObjects.Image[] = [];
  private readonly cap: number;

  constructor(private readonly scene: Phaser.Scene, cap = 400) { this.cap = cap; }

  get count(): number { return this.active.length; }

  spawn(spec: ParticleSpec): void {
    if (this.active.length >= this.cap) return;
    const sprite = this.pool.pop() ?? this.scene.add.image(0, 0, spec.key);
    sprite.setTexture(spec.key).setPosition(spec.x, spec.y).setVisible(true).setActive(true);
    sprite.setDepth(spec.depth ?? 8).setRotation(0);
    if (spec.tint === undefined) sprite.clearTint(); else sprite.setTint(spec.tint);
    this.active.push({
      sprite, age: 0, vx: spec.vx ?? 0, vy: spec.vy ?? 0, gravity: spec.gravity ?? 0, life: spec.life,
      scaleFrom: spec.scaleFrom ?? 1, scaleTo: spec.scaleTo ?? 1, alphaFrom: spec.alphaFrom ?? 1, alphaTo: spec.alphaTo ?? 0, spin: spec.spin ?? 0,
    });
  }

  update(deltaMs: number): void {
    const seconds = deltaMs / 1000;
    for (let index = this.active.length - 1; index >= 0; index--) {
      const particle = this.active[index]!;
      particle.age += deltaMs;
      if (particle.age >= particle.life) {
        particle.sprite.setVisible(false).setActive(false);
        this.pool.push(particle.sprite);
        this.active.splice(index, 1);
        continue;
      }
      const t = particle.age / particle.life;
      particle.vy += particle.gravity * seconds;
      particle.sprite.x += particle.vx * seconds;
      particle.sprite.y += particle.vy * seconds;
      particle.sprite.rotation += particle.spin * seconds;
      particle.sprite.setScale(particle.scaleFrom + (particle.scaleTo - particle.scaleFrom) * t);
      particle.sprite.setAlpha(particle.alphaFrom + (particle.alphaTo - particle.alphaFrom) * t);
    }
  }

  clear(): void {
    for (const particle of this.active) particle.sprite.destroy();
    for (const sprite of this.pool) sprite.destroy();
    this.active.length = 0; this.pool.length = 0;
  }
}
