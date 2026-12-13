import { describe, expect, it, vi } from 'vitest';
import {
  applyVideoEffectToCanvas,
  VIDEO_EFFECT_REGISTRY,
} from '../engine/videoEffectsRenderer';
import type { VideoEffectClip } from '../types/video.types';

function makeMockCanvas2D(): {
  ctx: CanvasRenderingContext2D;
  scratch: HTMLCanvasElement;
} {
  const grad = { addColorStop: vi.fn() };
  const ctx = {
    canvas: { width: 320, height: 180 },
    save: vi.fn(),
    restore: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    createRadialGradient: vi.fn(() => grad),
    createLinearGradient: vi.fn(() => grad),
    fillStyle: '#000',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    filter: 'none',
  } as unknown as CanvasRenderingContext2D;

  const scratchCtx = {
    clearRect: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D;

  const scratch = {
    width: 320,
    height: 180,
    getContext: vi.fn(() => scratchCtx),
  } as unknown as HTMLCanvasElement;

  return { ctx, scratch };
}

describe('videoEffectsRenderer', () => {
  it('exposes 12 curated video effects across motion, retro, and optical categories', () => {
    expect(VIDEO_EFFECT_REGISTRY).toHaveLength(12);
    const categories = new Set(VIDEO_EFFECT_REGISTRY.map((e) => e.category));
    expect(categories).toEqual(new Set(['motion', 'retro', 'optical']));
  });

  it('deterministically renders every registered visual effect without throwing', () => {
    for (const def of VIDEO_EFFECT_REGISTRY) {
      const { ctx, scratch } = makeMockCanvas2D();
      const effect: VideoEffectClip = {
        id: `fx-${def.id}`,
        effectId: def.id,
        label: def.label,
        startMs: 500,
        endMs: 3500,
        intensity: def.defaultIntensity,
        speed: def.defaultSpeed,
      };

      expect(() =>
        applyVideoEffectToCanvas(ctx, 320, 180, effect, 1250, scratch),
      ).not.toThrow();
    }
  });

  it('skips rendering cleanly when intensity is 0', () => {
    const { ctx, scratch } = makeMockCanvas2D();
    applyVideoEffectToCanvas(
      ctx,
      320,
      180,
      {
        id: 'fx-zero',
        effectId: 'cinema-bars',
        label: '電影寬銀幕',
        startMs: 0,
        endMs: 2000,
        intensity: 0,
        speed: 1,
      },
      1000,
      scratch,
    );
    expect(ctx.fillRect).not.toHaveBeenCalled();
  });
});
