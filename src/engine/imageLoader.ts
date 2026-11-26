import { extractPaletteFromImage } from './paletteExtractor';
import type { ExtractedPalette } from '../types/editor';

const imageCache = new Map<string, HTMLImageElement>();

export interface LoadedPhotoResult {
  src: string;
  width: number;
  height: number;
  name: string;
  image: HTMLImageElement;
  palette: ExtractedPalette;
}

export function getCachedImage(src: string | null): HTMLImageElement | null {
  if (!src) return null;
  return imageCache.get(src) ?? null;
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => reject(new Error('圖片載入失敗'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('無法解析圖片內容'));
      }
    };
    reader.onerror = () => reject(new Error('讀取檔案失敗'));
    reader.readAsDataURL(file);
  });
}

/**
 * Loads an image File/Blob, normalizes extreme dimensions (>4096px) if needed
 * to keep memory crisp on mobile browsers, and extracts its coordinated palette.
 */
export async function loadPhotoFile(file: File): Promise<LoadedPhotoResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('UNSUPPORTED_FILE_TYPE');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  let img = await loadImageElement(rawDataUrl);
  let finalSrc = rawDataUrl;

  const maxAllowedEdge = 4096;
  const maxDim = Math.max(img.naturalWidth, img.naturalHeight);
  if (maxDim > maxAllowedEdge) {
    const scale = maxAllowedEdge / maxDim;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      finalSrc = canvas.toDataURL('image/jpeg', 0.94);
      img = await loadImageElement(finalSrc);
    }
  }

  const palette = await extractPaletteFromImage(img);
  return {
    src: finalSrc,
    width: img.naturalWidth,
    height: img.naturalHeight,
    name: file.name || 'photo.jpg',
    image: img,
    palette,
  };
}
