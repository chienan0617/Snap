import { getFilterDefinition, type FilterRecipe } from '../registries/filters';
import type { ToneAdjustments } from '../types/editor';

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Deterministic fast hash for grain so film texture never flickers between re-renders.
 */
function deterministicNoise(index: number): number {
  let x = (index + 1) * 374761393;
  x = (x ^ (x >> 13)) * 1274126177;
  x = x ^ (x >> 16);
  return (x & 0xff) / 127.5 - 1;
}

export function hasActiveAdjustments(adj?: ToneAdjustments): boolean {
  if (!adj) return false;
  return (
    adj.brightness !== 0 ||
    adj.contrast !== 0 ||
    adj.saturation !== 0 ||
    adj.temperature !== 0 ||
    adj.vignette !== 0 ||
    adj.grain !== 0
  );
}

export function interpolateRecipe(
  recipe: FilterRecipe,
  intensityPct: number,
  adjustments?: ToneAdjustments,
): FilterRecipe {
  const t = Math.max(0, Math.min(1, intensityPct / 100));
  const adj = adjustments;

  const baseBrightness = recipe.brightness * t;
  const baseContrast = 1 + (recipe.contrast - 1) * t;
  const baseSaturation = 1 + (recipe.saturation - 1) * t;
  const baseTemperature = recipe.temperature * t;
  const baseVignette = recipe.vignette * t;
  const baseGrain = recipe.grain * t;

  return {
    brightness: baseBrightness + (adj ? adj.brightness / 130 : 0),
    contrast: Math.max(0.35, baseContrast * (adj ? 1 + adj.contrast / 85 : 1)),
    saturation: Math.max(0, baseSaturation * (adj ? Math.max(0, 1 + adj.saturation / 100) : 1)),
    temperature: baseTemperature + (adj ? adj.temperature / 65 : 0),
    fade: recipe.fade * t,
    tint: recipe.tint
      ? [recipe.tint[0], recipe.tint[1], recipe.tint[2], recipe.tint[3] * t]
      : undefined,
    vignette: Math.min(0.75, baseVignette + (adj ? adj.vignette / 155 : 0)),
    grain: Math.min(34, baseGrain + (adj ? adj.grain * 0.24 : 0)),
  };
}

/**
 * Renders the source image through the selected non-destructive filter recipe
 * combined with Phase 2 manual tone adjustments.
 */
export function renderFilteredImageCanvas(
  sourceImg: HTMLImageElement,
  filterId: string,
  intensity: number,
  maxDimension?: number,
  adjustments?: ToneAdjustments,
): HTMLCanvasElement {
  const naturalW = sourceImg.naturalWidth || sourceImg.width;
  const naturalH = sourceImg.naturalHeight || sourceImg.height;

  let targetW = naturalW;
  let targetH = naturalH;
  if (maxDimension && Math.max(naturalW, naturalH) > maxDimension) {
    const ratio = maxDimension / Math.max(naturalW, naturalH);
    targetW = Math.max(1, Math.round(naturalW * ratio));
    targetH = Math.max(1, Math.round(naturalH * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.drawImage(sourceImg, 0, 0, targetW, targetH);

  const def = getFilterDefinition(filterId);
  const presetActive = def.id !== 'original' && intensity > 0;
  const manualActive = hasActiveAdjustments(adjustments);

  if (!presetActive && !manualActive) {
    return canvas;
  }

  const r = interpolateRecipe(def.recipe, presetActive ? intensity : 0, adjustments);
  const imageData = ctx.getImageData(0, 0, targetW, targetH);
  const data = imageData.data;

  const brightnessOffset = r.brightness * 255;
  const contrast = r.contrast;
  const saturation = r.saturation;
  const tempR = r.temperature * 26;
  const tempB = -r.temperature * 26;
  const fadeLift = r.fade * 255;
  const fadeCompress = 1 - r.fade * 0.55;
  const tintR = r.tint ? r.tint[0] : 0;
  const tintG = r.tint ? r.tint[1] : 0;
  const tintB = r.tint ? r.tint[2] : 0;
  const tintA = r.tint ? r.tint[3] : 0;
  const grainAmp = r.grain;

  for (let i = 0, px = 0; i < data.length; i += 4, px += 1) {
    let red = data[i];
    let green = data[i + 1];
    let blue = data[i + 2];

    red += brightnessOffset + tempR;
    green += brightnessOffset;
    blue += brightnessOffset + tempB;

    red = (red - 128) * contrast + 128;
    green = (green - 128) * contrast + 128;
    blue = (blue - 128) * contrast + 128;

    if (saturation !== 1) {
      const luma = 0.2126 * red + 0.7152 * green + 0.7152 * 0 + 0.0722 * blue;
      red = luma + (red - luma) * saturation;
      green = luma + (green - luma) * saturation;
      blue = luma + (blue - luma) * saturation;
    }

    if (fadeLift > 0) {
      red = red * fadeCompress + fadeLift;
      green = green * fadeCompress + fadeLift;
      blue = blue * fadeCompress + fadeLift;
    }

    if (tintA > 0) {
      red = red * (1 - tintA) + tintR * tintA;
      green = green * (1 - tintA) + tintG * tintA;
      blue = blue * (1 - tintA) + tintB * tintA;
    }

    if (grainAmp > 0.5) {
      const n = deterministicNoise(px) * grainAmp;
      red += n;
      green += n;
      blue += n;
    }

    data[i] = clampByte(red);
    data[i + 1] = clampByte(green);
    data[i + 2] = clampByte(blue);
  }

  ctx.putImageData(imageData, 0, 0);

  if (r.vignette > 0.01) {
    const cx = targetW / 2;
    const cy = targetH / 2;
    const innerRadius = Math.min(targetW, targetH) * 0.34;
    const outerRadius = Math.hypot(cx, cy);
    const grad = ctx.createRadialGradient(cx, cy, innerRadius, cx, cy, outerRadius);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(0.65, `rgba(0, 0, 0, ${(r.vignette * 0.32).toFixed(3)})`);
    grad.addColorStop(1, `rgba(0, 0, 0, ${r.vignette.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, targetW, targetH);
  }

  return canvas;
}
