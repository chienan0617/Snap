import type { VideoEffectCategory, VideoEffectClip, VideoEffectId } from '../types/video.types';

export interface VideoEffectDefinition {
  id: VideoEffectId;
  label: string;
  shortTag: string;
  category: VideoEffectCategory;
  description: string;
  defaultIntensity: number;
  defaultSpeed: number;
}

export const VIDEO_EFFECT_CATEGORIES: readonly {
  id: 'all' | VideoEffectCategory;
  label: string;
}[] = [
  { id: 'all', label: '全部' },
  { id: 'motion', label: '動感' },
  { id: 'retro', label: '復古' },
  { id: 'optical', label: '光影' },
] as const;

export const VIDEO_EFFECT_REGISTRY: readonly VideoEffectDefinition[] = [
  {
    id: 'shake',
    label: '手持震動',
    shortTag: 'SHK',
    category: 'motion',
    description: '節奏感相機微震，適合卡點與衝擊畫面',
    defaultIntensity: 65,
    defaultSpeed: 1.2,
  },
  {
    id: 'zoom-pulse',
    label: '節拍律動',
    shortTag: 'PUL',
    category: 'motion',
    description: '跟隨節奏循環呼吸縮放畫面',
    defaultIntensity: 60,
    defaultSpeed: 1.0,
  },
  {
    id: 'flash',
    label: '快門閃白',
    shortTag: 'FLS',
    category: 'motion',
    description: '俐落高頻閃白過場與卡點張力',
    defaultIntensity: 70,
    defaultSpeed: 1.0,
  },
  {
    id: 'vhs',
    label: '復古 VHS',
    shortTag: 'VHS',
    category: 'retro',
    description: '掃描線、訊號追蹤條與磁帶微抖動',
    defaultIntensity: 72,
    defaultSpeed: 1.0,
  },
  {
    id: 'film-burn',
    label: '漏光膠片',
    shortTag: 'BRN',
    category: 'retro',
    description: '暖琥珀底片漏光掃描與柔和暗角',
    defaultIntensity: 70,
    defaultSpeed: 0.9,
  },
  {
    id: 'cinema-bars',
    label: '電影寬銀幕',
    shortTag: '2.39',
    category: 'retro',
    description: '上下漸入 2.39:1 經典電影黑邊遮幅',
    defaultIntensity: 85,
    defaultSpeed: 1.0,
  },
  {
    id: 'glitch',
    label: '數位故障',
    shortTag: 'GLT',
    category: 'optical',
    description: '橫向訊號錯位條紋與色偏撕裂',
    defaultIntensity: 68,
    defaultSpeed: 1.3,
  },
  {
    id: 'rgb-split',
    label: '色差分離',
    shortTag: 'RGB',
    category: 'optical',
    description: '紅青光學鏡頭色散分離效果',
    defaultIntensity: 65,
    defaultSpeed: 1.0,
  },
  {
    id: 'blur-focus',
    label: '柔焦夢幻',
    shortTag: 'HAL',
    category: 'optical',
    description: '暗房柔光溢散與微光暈焦點',
    defaultIntensity: 60,
    defaultSpeed: 0.8,
  },
  {
    id: 'vignette-pulse',
    label: '暗房脈衝',
    shortTag: 'VIG',
    category: 'optical',
    description: '呼吸式周邊壓暗聚焦主體',
    defaultIntensity: 75,
    defaultSpeed: 1.0,
  },
  {
    id: 'snow-particles',
    label: '飄雪光點',
    shortTag: 'SNW',
    category: 'optical',
    description: '輕盈漂浮柔焦光斑與雪粒氛圍',
    defaultIntensity: 65,
    defaultSpeed: 1.0,
  },
  {
    id: 'bw-flash',
    label: '黑白衝擊',
    shortTag: 'MONO',
    category: 'optical',
    description: '高反差單色底片強烈戲劇氛圍',
    defaultIntensity: 80,
    defaultSpeed: 1.0,
  },
] as const;

export function getVideoEffectDefinition(id: VideoEffectId): VideoEffectDefinition {
  return VIDEO_EFFECT_REGISTRY.find((e) => e.id === id) ?? VIDEO_EFFECT_REGISTRY[0];
}

function deterministicHash(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Pure deterministic Canvas2D visual effect compositor.
 * Uses only `timeMs`, `effect.startMs`, `effect.endMs`, `effect.intensity`, and `effect.speed`
 * so live playback and offline WebCodecs/MediaRecorder exports render frame-identically.
 */
export function applyVideoEffectToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  effect: VideoEffectClip,
  timeMs: number,
  scratchCanvas: HTMLCanvasElement,
): void {
  const intensity = Math.max(0, Math.min(1, effect.intensity / 100));
  if (intensity <= 0.005 || width <= 0 || height <= 0) return;

  const speed = Math.max(0.25, Math.min(3, effect.speed || 1));
  const elapsedSec = Math.max(0, (timeMs - effect.startMs) / 1000);
  const totalSec = Math.max(0.1, (effect.endMs - effect.startMs) / 1000);
  const progress = Math.max(0, Math.min(1, elapsedSec / totalSec));
  const t = elapsedSec * speed;

  const ensureScratchSnapshot = (): CanvasRenderingContext2D | null => {
    if (scratchCanvas.width !== width || scratchCanvas.height !== height) {
      scratchCanvas.width = width;
      scratchCanvas.height = height;
    }
    const sCtx = scratchCanvas.getContext('2d');
    if (!sCtx) return null;
    sCtx.clearRect(0, 0, width, height);
    sCtx.drawImage(ctx.canvas, 0, 0, width, height);
    return sCtx;
  };

  switch (effect.effectId) {
    case 'shake': {
      const sCtx = ensureScratchSnapshot();
      if (!sCtx) return;
      const amp = Math.min(width, height) * 0.028 * intensity;
      const offsetX = (Math.sin(t * 29.3) * 0.65 + Math.cos(t * 47.1) * 0.35) * amp;
      const offsetY = (Math.cos(t * 33.7) * 0.65 + Math.sin(t * 53.9) * 0.35) * amp;
      const rot = Math.sin(t * 21.4) * 0.022 * intensity;
      const zoom = 1 + 0.08 * intensity;

      ctx.save();
      ctx.fillStyle = '#0B0C10';
      ctx.fillRect(0, 0, width, height);
      ctx.translate(width / 2 + offsetX, height / 2 + offsetY);
      ctx.rotate(rot);
      ctx.scale(zoom, zoom);
      ctx.drawImage(scratchCanvas, -width / 2, -height / 2, width, height);
      ctx.restore();
      return;
    }

    case 'zoom-pulse': {
      const sCtx = ensureScratchSnapshot();
      if (!sCtx) return;
      const beat = 0.5 + 0.5 * Math.sin(t * Math.PI * 3.2 - Math.PI / 2);
      const zoom = 1 + Math.pow(beat, 2.2) * 0.18 * intensity;
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.scale(zoom, zoom);
      ctx.drawImage(scratchCanvas, -width / 2, -height / 2, width, height);
      ctx.restore();
      return;
    }

    case 'flash': {
      const cycle = (t * 2.4) % 1;
      const flashAlpha = Math.max(0, 1 - cycle * 4.2) * 0.78 * intensity;
      if (flashAlpha > 0.01) {
        ctx.save();
        ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
      return;
    }

    case 'vhs': {
      const sCtx = ensureScratchSnapshot();
      if (!sCtx) return;

      // Subtle horizontal jitter + chromatic offset
      const jitterX = (deterministicHash(Math.floor(t * 24)) - 0.5) * 6 * intensity;
      ctx.save();
      ctx.drawImage(scratchCanvas, jitterX, 0, width, height);

      // Subtle cyan/red channel ghosting
      const shift = Math.max(1.5, width * 0.006 * intensity);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.2 * intensity;
      ctx.drawImage(scratchCanvas, -shift, 0, width, height);
      ctx.drawImage(scratchCanvas, shift, 0, width, height);
      ctx.restore();

      // CRT Scanlines
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${(0.22 * intensity).toFixed(3)})`;
      const step = Math.max(3, Math.round(height / 180));
      for (let y = 0; y < height; y += step * 2) {
        ctx.fillRect(0, y, width, Math.max(1, Math.round(step * 0.7)));
      }

      // Rolling VHS tracking distortion bar
      const barY = ((t * 0.35) % 1.2 - 0.1) * height;
      const barH = Math.max(10, height * 0.045);
      ctx.drawImage(
        scratchCanvas,
        0,
        Math.max(0, Math.min(height - barH, barY)),
        width,
        barH,
        (Math.sin(t * 17) * 8 + 4) * intensity,
        barY,
        width,
        barH,
      );
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.1 * intensity).toFixed(3)})`;
      ctx.fillRect(0, barY, width, 2);
      ctx.restore();
      return;
    }

    case 'film-burn': {
      ctx.save();
      const sweepX = (0.15 + 0.7 * (0.5 + 0.5 * Math.sin(t * 1.45))) * width;
      const sweepY = (0.2 + 0.55 * (0.5 + 0.5 * Math.cos(t * 0.95))) * height;
      const r = Math.max(width, height) * (0.55 + 0.18 * Math.sin(t * 2.1));

      ctx.globalCompositeOperation = 'screen';
      const grad = ctx.createRadialGradient(sweepX, sweepY, 0, sweepX, sweepY, r);
      grad.addColorStop(0, `rgba(255, 194, 112, ${(0.58 * intensity).toFixed(3)})`);
      grad.addColorStop(0.38, `rgba(232, 112, 54, ${(0.34 * intensity).toFixed(3)})`);
      grad.addColorStop(0.75, `rgba(176, 56, 36, ${(0.12 * intensity).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Edge warm flare
      const edgeGrad = ctx.createLinearGradient(0, 0, width * 0.45, 0);
      edgeGrad.addColorStop(0, `rgba(255, 152, 74, ${(0.32 * intensity).toFixed(3)})`);
      edgeGrad.addColorStop(1, 'rgba(255, 152, 74, 0)');
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(0, 0, width * 0.45, height);
      ctx.restore();
      return;
    }

    case 'cinema-bars': {
      const rampIn = Math.min(1, progress * 6);
      const rampOut = Math.min(1, (1 - progress) * 6);
      const ease = Math.min(rampIn, rampOut);
      const barH = Math.round(height * 0.135 * intensity * ease);
      if (barH <= 0) return;
      ctx.save();
      ctx.fillStyle = '#050608';
      ctx.fillRect(0, 0, width, barH);
      ctx.fillRect(0, height - barH, width, barH);
      ctx.restore();
      return;
    }

    case 'glitch': {
      const sCtx = ensureScratchSnapshot();
      if (!sCtx) return;
      const frameStep = Math.floor(t * 16);
      const sliceCount = 8;

      ctx.save();
      for (let i = 0; i < sliceCount; i += 1) {
        const h1 = deterministicHash(frameStep * 31 + i * 17);
        if (h1 < 0.35) continue;
        const h2 = deterministicHash(frameStep * 13 + i * 29);
        const h3 = deterministicHash(frameStep * 41 + i * 7);

        const sy = Math.floor(h2 * height);
        const sh = Math.max(4, Math.floor((0.02 + h3 * 0.08) * height));
        const safeSh = Math.min(sh, height - sy);
        if (safeSh <= 0) continue;

        const shiftX = (h1 - 0.5) * width * 0.14 * intensity;
        ctx.drawImage(scratchCanvas, 0, sy, width, safeSh, shiftX, sy, width, safeSh);

        if (h3 > 0.65) {
          ctx.fillStyle =
            i % 2 === 0
              ? `rgba(220, 72, 72, ${(0.18 * intensity).toFixed(3)})`
              : `rgba(96, 198, 224, ${(0.18 * intensity).toFixed(3)})`;
          ctx.fillRect(0, sy, width, Math.min(safeSh, 6));
        }
      }
      ctx.restore();
      return;
    }

    case 'rgb-split': {
      const sCtx = ensureScratchSnapshot();
      if (!sCtx) return;
      const pulse = 0.7 + 0.3 * Math.sin(t * 4.5);
      const offset = Math.max(2, Math.min(width, height) * 0.016 * intensity * pulse);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.24 * intensity;
      ctx.drawImage(scratchCanvas, -offset, 0, width, height);
      ctx.drawImage(scratchCanvas, offset, 0, width, height);

      // Subtle red-left / cyan-right fringes
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.16 * intensity;
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(0, 0, Math.ceil(offset * 1.4), height);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(width - Math.ceil(offset * 1.4), 0, Math.ceil(offset * 1.4), height);
      ctx.restore();
      return;
    }

    case 'blur-focus': {
      const sCtx = ensureScratchSnapshot();
      if (!sCtx) return;
      const blurPx = Math.max(2, Math.round(14 * intensity));
      ctx.save();
      ctx.filter = `blur(${blurPx}px) brightness(${(1 + 0.12 * intensity).toFixed(2)})`;
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.45 * intensity;
      ctx.drawImage(scratchCanvas, 0, 0, width, height);
      ctx.restore();
      return;
    }

    case 'vignette-pulse': {
      const pulse = 0.72 + 0.28 * Math.sin(t * 2.8);
      const alpha = Math.min(0.92, 0.78 * intensity * pulse);
      ctx.save();
      const grad = ctx.createRadialGradient(
        width / 2,
        height / 2,
        Math.min(width, height) * 0.22,
        width / 2,
        height / 2,
        Math.hypot(width, height) * 0.56,
      );
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(1, `rgba(5, 6, 9, ${alpha.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
      return;
    }

    case 'snow-particles': {
      const count = Math.max(18, Math.round(48 * intensity));
      const shortEdge = Math.min(width, height);
      ctx.save();
      for (let i = 0; i < count; i += 1) {
        const seedX = deterministicHash(i * 19.1 + 3.7);
        const seedY = deterministicHash(i * 37.3 + 11.2);
        const seedSize = deterministicHash(i * 53.7 + 1.9);
        const fallSpeed = 0.08 + seedSize * 0.16;
        const driftFreq = 1.2 + seedX * 2.2;

        const yNorm = (seedY + t * fallSpeed) % 1.08 - 0.04;
        const xNorm =
          (seedX + Math.sin(t * driftFreq + i) * 0.035 + 1) % 1;
        const radius = Math.max(1.2, (0.0028 + seedSize * 0.0085) * shortEdge);
        const alpha = (0.28 + seedSize * 0.52) * intensity;

        const px = xNorm * width;
        const py = yNorm * height;
        const g = ctx.createRadialGradient(px, py, 0, px, py, radius * 1.8);
        g.addColorStop(0, `rgba(244, 245, 247, ${alpha.toFixed(3)})`);
        g.addColorStop(1, 'rgba(244, 245, 247, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, radius * 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    case 'bw-flash': {
      const sCtx = ensureScratchSnapshot();
      if (!sCtx) return;
      const contrast = (1 + 0.35 * intensity).toFixed(2);
      ctx.save();
      ctx.filter = `grayscale(${intensity.toFixed(2)}) contrast(${contrast})`;
      ctx.drawImage(scratchCanvas, 0, 0, width, height);
      ctx.restore();
    }
  }
}
