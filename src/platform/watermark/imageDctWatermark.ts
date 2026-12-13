import {
  bitsToPacket,
  decodeWatermarkPacket,
  encodeWatermarkPacket,
  packetToBits,
  WATERMARK_PACKET_BITS,
} from './watermarkPayload';
import type { WatermarkPayload } from './watermarkTypes';

const BLOCK_SIZE = 8;
const TILE_COLS = 11;
const TILE_ROWS = 8; // 11 * 8 = 88 === WATERMARK_PACKET_BITS
const MIN_OPAQUE_ALPHA = 240;

/**
 * Precomputed orthonormal 2D 8x8 DCT basis vectors for mid-frequency conjugate pair
 * (u=2, v=3) and (u=3, v=2). Both share identical radial frequency sqrt(13), so JPEG
 * and H.264 quantize them nearly identically while keeping perturbations imperceptible.
 */
function buildDctBasis(u: number, v: number): Float64Array {
  const basis = new Float64Array(BLOCK_SIZE * BLOCK_SIZE);
  const cu = u === 0 ? Math.SQRT1_2 : 1;
  const cv = v === 0 ? Math.SQRT1_2 : 1;
  const scale = 0.25 * cu * cv;

  for (let y = 0; y < BLOCK_SIZE; y += 1) {
    const cosY = Math.cos(((2 * y + 1) * v * Math.PI) / 16);
    for (let x = 0; x < BLOCK_SIZE; x += 1) {
      const cosX = Math.cos(((2 * x + 1) * u * Math.PI) / 16);
      basis[y * BLOCK_SIZE + x] = scale * cosX * cosY;
    }
  }
  return basis;
}

const BASIS_A = buildDctBasis(2, 3);
const BASIS_B = buildDctBasis(3, 2);

/**
 * Deterministic bijection mapping tile-local index [0..87] -> watermark bit index [0..87].
 * Guarantees every 88x64px patch contains a complete copy of all 88 bits.
 */
const TILE_BIT_PERMUTATION: Uint8Array = (() => {
  const perm = new Uint8Array(WATERMARK_PACKET_BITS);
  for (let i = 0; i < WATERMARK_PACKET_BITS; i += 1) {
    perm[i] = i;
  }
  let state = 0xca571987;
  for (let i = WATERMARK_PACKET_BITS - 1; i > 0; i -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = perm[i];
    perm[i] = perm[j];
    perm[j] = tmp;
  }
  return perm;
})();

function blockPolarity(bx: number, by: number): number {
  let h =
    Math.imul(bx + 0x9e3779b1, 0x85ebca6b) ^ Math.imul(by + 0xc2b2ae35, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = (h ^ (h >>> 12)) >>> 0;
  return (h & 1) === 0 ? 1 : -1;
}

function bitIndexForBlock(bx: number, by: number): number {
  const localIdx = (by % TILE_ROWS) * TILE_COLS + (bx % TILE_COLS);
  return TILE_BIT_PERMUTATION[localIdx];
}

function clampByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return Math.round(v);
}

export interface ImageDctEmbedStats {
  embeddedBlocks: number;
  skippedTransparentBlocks: number;
}

/**
 * Embeds an imperceptible, compression-resilient 8x8 DCT mid-frequency watermark
 * directly into an RGBA pixel buffer (mutates `rgba` in place).
 *
 * Uses perceptual JND variance masking:
 *  - Flat darkroom/gradient areas receive ultra-gentle separation (~48-50 dB PSNR)
 *  - Textured photo regions receive stronger separation to survive JPEG Q70 / H.264
 *  - Blocks containing semi-transparent/transparent pixels (alpha < 240) are untouched
 */
export function embedImageDctWatermark(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  payload: WatermarkPayload,
): ImageDctEmbedStats {
  const cols = Math.floor(width / BLOCK_SIZE);
  const rows = Math.floor(height / BLOCK_SIZE);
  if (cols <= 0 || rows <= 0) {
    return { embeddedBlocks: 0, skippedTransparentBlocks: 0 };
  }

  const bits = packetToBits(encodeWatermarkPacket(payload));
  const blockY = new Float64Array(BLOCK_SIZE * BLOCK_SIZE);

  let embeddedBlocks = 0;
  let skippedTransparentBlocks = 0;

  for (let by = 0; by < rows; by += 1) {
    const startY = by * BLOCK_SIZE;
    for (let bx = 0; bx < cols; bx += 1) {
      const startX = bx * BLOCK_SIZE;

      let opaque = true;
      let sumY = 0;
      let sumY2 = 0;

      for (let dy = 0; dy < BLOCK_SIZE; dy += 1) {
        const rowOffset = ((startY + dy) * width + startX) * 4;
        const bRow = dy * BLOCK_SIZE;
        for (let dx = 0; dx < BLOCK_SIZE; dx += 1) {
          const pIdx = rowOffset + dx * 4;
          if (rgba[pIdx + 3] < MIN_OPAQUE_ALPHA) {
            opaque = false;
            break;
          }
          const yVal =
            0.299 * rgba[pIdx] + 0.587 * rgba[pIdx + 1] + 0.114 * rgba[pIdx + 2];
          blockY[bRow + dx] = yVal;
          sumY += yVal;
          sumY2 += yVal * yVal;
        }
        if (!opaque) break;
      }

      if (!opaque) {
        skippedTransparentBlocks += 1;
        continue;
      }

      let cA = 0;
      let cB = 0;
      for (let i = 0; i < 64; i += 1) {
        const yVal = blockY[i];
        cA += yVal * BASIS_A[i];
        cB += yVal * BASIS_B[i];
      }

      const bitIdx = bitIndexForBlock(bx, by);
      const targetSign = (bits[bitIdx] === 1 ? 1 : -1) * blockPolarity(bx, by);
      const currentDiff = cA - cB;

      // Perceptual JND masking based on local luminance standard deviation
      const meanY = sumY / 64;
      const variance = Math.max(0, sumY2 / 64 - meanY * meanY);
      const stdDev = Math.sqrt(variance);
      const targetMargin = stdDev < 6 ? 12 : stdDev < 24 ? 18 : 24;

      const signedDiff = targetSign * currentDiff;
      if (signedDiff >= targetMargin) {
        embeddedBlocks += 1;
        continue;
      }

      // Clamp max per-block shift so high-contrast edges never show visible ringing
      const neededShift = Math.min(34, targetMargin - signedDiff);
      const deltaCoeff = 0.5 * targetSign * neededShift;

      for (let dy = 0; dy < BLOCK_SIZE; dy += 1) {
        const rowOffset = ((startY + dy) * width + startX) * 4;
        const bRow = dy * BLOCK_SIZE;
        for (let dx = 0; dx < BLOCK_SIZE; dx += 1) {
          const idx = bRow + dx;
          const deltaY = deltaCoeff * (BASIS_A[idx] - BASIS_B[idx]);
          const pIdx = rowOffset + dx * 4;
          rgba[pIdx] = clampByte(rgba[pIdx] + deltaY);
          rgba[pIdx + 1] = clampByte(rgba[pIdx + 1] + deltaY);
          rgba[pIdx + 2] = clampByte(rgba[pIdx + 2] + deltaY);
        }
      }

      embeddedBlocks += 1;
    }
  }

  return { embeddedBlocks, skippedTransparentBlocks };
}

export interface ImageDctExtractResult {
  payload: WatermarkPayload | null;
  confidence: number;
  sampledBlocks: number;
}

/**
 * Extracts and validates the 8x8 DCT mid-frequency watermark from an RGBA pixel buffer.
 * Uses soft-clipped correlation voting across all opaque blocks so high-contrast natural
 * edges cannot drown out the spread-spectrum watermark signal.
 */
export function extractImageDctWatermark(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): ImageDctExtractResult {
  const cols = Math.floor(width / BLOCK_SIZE);
  const rows = Math.floor(height / BLOCK_SIZE);
  if (cols <= 0 || rows <= 0) {
    return { payload: null, confidence: 0, sampledBlocks: 0 };
  }

  const bitVotes = new Float64Array(WATERMARK_PACKET_BITS);
  const bitCounts = new Uint32Array(WATERMARK_PACKET_BITS);
  let sampledBlocks = 0;

  for (let by = 0; by < rows; by += 1) {
    const startY = by * BLOCK_SIZE;
    for (let bx = 0; bx < cols; bx += 1) {
      const startX = bx * BLOCK_SIZE;

      let opaque = true;
      let cA = 0;
      let cB = 0;

      for (let dy = 0; dy < BLOCK_SIZE; dy += 1) {
        const rowOffset = ((startY + dy) * width + startX) * 4;
        const bRow = dy * BLOCK_SIZE;
        for (let dx = 0; dx < BLOCK_SIZE; dx += 1) {
          const pIdx = rowOffset + dx * 4;
          if (rgba[pIdx + 3] < MIN_OPAQUE_ALPHA) {
            opaque = false;
            break;
          }
          const yVal =
            0.299 * rgba[pIdx] + 0.587 * rgba[pIdx + 1] + 0.114 * rgba[pIdx + 2];
          const bIdx = bRow + dx;
          cA += yVal * BASIS_A[bIdx];
          cB += yVal * BASIS_B[bIdx];
        }
        if (!opaque) break;
      }

      if (!opaque) continue;

      const bitIdx = bitIndexForBlock(bx, by);
      const pol = blockPolarity(bx, by);
      // Soft-clipping via tanh bounds outlier high-contrast blocks to [-1, +1]
      const softVote = Math.tanh((pol * (cA - cB)) / 10);
      bitVotes[bitIdx] += softVote;
      bitCounts[bitIdx] += 1;
      sampledBlocks += 1;
    }
  }

  if (sampledBlocks < WATERMARK_PACKET_BITS) {
    return { payload: null, confidence: 0, sampledBlocks };
  }

  const bits = new Uint8Array(WATERMARK_PACKET_BITS);
  let strengthSum = 0;
  for (let i = 0; i < WATERMARK_PACKET_BITS; i += 1) {
    if (bitCounts[i] === 0) {
      return { payload: null, confidence: 0, sampledBlocks };
    }
    const avgVote = bitVotes[i] / bitCounts[i];
    bits[i] = avgVote >= 0 ? 1 : 0;
    strengthSum += Math.abs(avgVote);
  }

  const packet = bitsToPacket(bits);
  const decoded = decodeWatermarkPacket(packet);
  if (!decoded) {
    return { payload: null, confidence: 0, sampledBlocks };
  }

  const meanStrength = strengthSum / WATERMARK_PACKET_BITS;
  const confidence = Math.max(55, Math.min(100, Math.round(meanStrength * 115)));

  return {
    payload: decoded,
    confidence,
    sampledBlocks,
  };
}

/**
 * Convenience wrapper for HTMLCanvasElement (2D context) in browser environments.
 */
export function embedCanvasDctWatermark(
  canvas: HTMLCanvasElement,
  payload: WatermarkPayload,
): ImageDctEmbedStats {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width < BLOCK_SIZE || canvas.height < BLOCK_SIZE) {
    return { embeddedBlocks: 0, skippedTransparentBlocks: 0 };
  }
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const stats = embedImageDctWatermark(imageData.data, canvas.width, canvas.height, payload);
  ctx.putImageData(imageData, 0, 0);
  return stats;
}

export function extractCanvasDctWatermark(canvas: HTMLCanvasElement): ImageDctExtractResult {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width < BLOCK_SIZE || canvas.height < BLOCK_SIZE) {
    return { payload: null, confidence: 0, sampledBlocks: 0 };
  }
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return extractImageDctWatermark(imageData.data, canvas.width, canvas.height);
}
