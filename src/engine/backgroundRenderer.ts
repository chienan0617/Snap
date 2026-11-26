import type { BackgroundState } from '../types/editor';

/**
 * Draws the active canvas background (smart gradient, solid, custom gradient, or
 * Gaussian-blurred extended source photo) onto any Canvas2D context.
 */
export function drawCanvasBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  background: BackgroundState,
  sourceImage: HTMLImageElement | null,
): void {
  ctx.save();

  if (background.mode === 'solid') {
    ctx.fillStyle = background.solidColor;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
    return;
  }

  if (background.mode === 'blur' && sourceImage) {
    const imgW = sourceImage.naturalWidth || sourceImage.width;
    const imgH = sourceImage.naturalHeight || sourceImage.height;
    const coverScale = Math.max(width / imgW, height / imgH) * 1.12;
    const drawW = imgW * coverScale;
    const drawH = imgH * coverScale;
    const dx = (width - drawW) / 2;
    const dy = (height - drawH) / 2;

    const blurPx = Math.max(4, Math.round((background.blurAmount / 100) * (Math.min(width, height) * 0.045)));

    // Use a downscaled blur pass when blur is strong for silky Safari + Chrome consistency
    const scratch = document.createElement('canvas');
    const downsample = 0.25;
    scratch.width = Math.max(64, Math.round(width * downsample));
    scratch.height = Math.max(64, Math.round(height * downsample));
    const sCtx = scratch.getContext('2d');
    if (sCtx) {
      sCtx.filter = `blur(${Math.max(2, Math.round(blurPx * downsample))}px)`;
      sCtx.drawImage(
        sourceImage,
        dx * downsample,
        dy * downsample,
        drawW * downsample,
        drawH * downsample,
      );
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(scratch, 0, 0, width, height);
    } else {
      ctx.drawImage(sourceImage, dx, dy, drawW, drawH);
    }

    // Subtle darkroom contrast veil so foreground photo/text stays legible
    ctx.fillStyle = 'rgba(11, 12, 16, 0.22)';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
    return;
  }

  // Default: 'smart-gradient' or 'custom-gradient'
  const rad = ((background.gradientAngle - 90) * Math.PI) / 180;
  const cx = width / 2;
  const cy = height / 2;
  const halfDiag = Math.hypot(width, height) / 2;
  const x0 = cx - Math.cos(rad) * halfDiag;
  const y0 = cy - Math.sin(rad) * halfDiag;
  const x1 = cx + Math.cos(rad) * halfDiag;
  const y1 = cy + Math.sin(rad) * halfDiag;

  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  grad.addColorStop(0, background.gradientStart);
  grad.addColorStop(1, background.gradientEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}
