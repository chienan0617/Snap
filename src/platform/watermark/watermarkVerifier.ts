import { extractAudioSpreadWatermark } from './audioSpreadWatermark';
import {
  embedPngWatermarkBytes,
  extractContainerWatermarkMetadata,
} from './containerMetadata';
import {
  embedCanvasDctWatermark,
  extractCanvasDctWatermark,
} from './imageDctWatermark';
import { areWatermarkPayloadsEqual } from './watermarkPayload';
import type {
  WatermarkLayerResult,
  WatermarkPayload,
  WatermarkVerificationReport,
  WatermarkVerificationVerdict,
} from './watermarkTypes';

function getLowerExt(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : '';
}

function classifyMediaKind(
  fileName: string,
  mimeType: string,
): 'image' | 'video' | 'audio' | 'zip' | 'pptx' | 'pdf' | 'unknown' {
  const ext = getLowerExt(fileName);
  const mime = mimeType.toLowerCase();

  if (ext === 'pptx' || mime.includes('presentationml')) return 'pptx';
  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (ext === 'zip' || mime === 'application/zip' || mime === 'application/x-zip-compressed') {
    return 'zip';
  }
  if (
    ext === 'png' ||
    ext === 'jpg' ||
    ext === 'jpeg' ||
    ext === 'webp' ||
    mime.startsWith('image/')
  ) {
    return 'image';
  }
  if (ext === 'mp4' || ext === 'webm' || ext === 'mov' || mime.startsWith('video/')) {
    return 'video';
  }
  if (
    ext === 'wav' ||
    ext === 'mp3' ||
    ext === 'm4a' ||
    ext === 'ogg' ||
    ext === 'aac' ||
    mime.startsWith('audio/')
  ) {
    return 'audio';
  }
  return 'unknown';
}

async function decodeImageBlobToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  if (typeof document === 'undefined') {
    throw new Error('DOM canvas unavailable');
  }

  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas 2D context unavailable');
      ctx.drawImage(bitmap, 0, 0);
      return canvas;
    } finally {
      bitmap.close();
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image'));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(img, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Helper for image blobs (e.g., cutout stickers or rasterized slides):
 * Applies Layer 1 8x8 DCT pixel watermark + Layer 2 PNG tEXt metadata chunk in one step.
 */
export async function embedWatermarkIntoPngBlob(
  pngBlob: Blob,
  payload: WatermarkPayload,
): Promise<Blob> {
  try {
    const canvas = await decodeImageBlobToCanvas(pngBlob);
    embedCanvasDctWatermark(canvas, payload);
    const encoded = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))),
        'image/png',
      );
    });
    const bytes = new Uint8Array(await encoded.arrayBuffer());
    const withMeta = embedPngWatermarkBytes(bytes, payload);
    const copy = new Uint8Array(withMeta.byteLength);
    copy.set(withMeta);
    return new Blob([copy.buffer], { type: 'image/png' });
  } catch {
    // Fallback to metadata-only if DOM canvas is unavailable (e.g., headless Node tests)
    const bytes = new Uint8Array(await pngBlob.arrayBuffer());
    const withMeta = embedPngWatermarkBytes(bytes, payload);
    const copy = new Uint8Array(withMeta.byteLength);
    copy.set(withMeta);
    return new Blob([copy.buffer], { type: 'image/png' });
  }
}

function dataUrlToBlobSync(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) {
    return new Blob([], { type: 'image/png' });
  }
  const header = dataUrl.slice(0, commaIdx);
  const mimeMatch = /^data:([^;,]+)/i.exec(header);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(dataUrl.slice(commaIdx + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes.buffer], { type: mimeType });
}

/**
 * Helper for PNG data URLs (used by Slides PDF & PNG-ZIP exporters):
 * Embeds Layer 1 8x8 DCT pixel watermark into the slide image and returns watermarked PNG data URL + raw bytes.
 */
export async function embedWatermarkIntoPngDataUrl(
  pngDataUrl: string,
  payload: WatermarkPayload,
): Promise<{ dataUrl: string; pngBytes: Uint8Array }> {
  const rawBlob = dataUrlToBlobSync(pngDataUrl);
  const watermarkedBlob = await embedWatermarkIntoPngBlob(rawBlob, payload);
  const pngBytes = new Uint8Array(await watermarkedBlob.arrayBuffer());

  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < pngBytes.length; i += chunkSize) {
    const slice = pngBytes.subarray(i, Math.min(pngBytes.length, i + chunkSize));
    binary += String.fromCharCode(...slice);
  }
  const dataUrl = `data:image/png;base64,${btoa(binary)}`;
  return { dataUrl, pngBytes };
}

/** Pure-TS 16-bit PCM WAV decoder fallback so WAV audio verification works even without Web Audio. */
function decodePcm16WavFallback(
  bytes: Uint8Array,
): { channels: Float32Array[]; sampleRate: number } | null {
  if (
    bytes.length < 44 ||
    bytes[0] !== 0x52 ||
    bytes[1] !== 0x49 ||
    bytes[2] !== 0x46 ||
    bytes[3] !== 0x46
  ) {
    return null;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= bytes.length) {
    const id = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3],
    );
    const size = view.getUint32(offset + 4, true);
    if (id === 'fmt ' && offset + 8 + 16 <= bytes.length) {
      audioFormat = view.getUint16(offset + 8, true);
      numChannels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      bitsPerSample = view.getUint16(offset + 22, true);
    } else if (id === 'data') {
      dataOffset = offset + 8;
      dataSize = Math.min(size, bytes.length - dataOffset);
      break;
    }
    offset += 8 + size + (size % 2);
  }

  if (audioFormat !== 1 || bitsPerSample !== 16 || numChannels < 1 || dataOffset < 0) {
    return null;
  }

  const frameCount = Math.floor(dataSize / (numChannels * 2));
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch += 1) {
    channels.push(new Float32Array(frameCount));
  }

  let cursor = dataOffset;
  for (let f = 0; f < frameCount; f += 1) {
    for (let ch = 0; ch < numChannels; ch += 1) {
      channels[ch][f] = view.getInt16(cursor, true) / 32768;
      cursor += 2;
    }
  }
  return { channels, sampleRate };
}

async function verifyImageSignalLayer(blob: Blob): Promise<WatermarkLayerResult> {
  try {
    const canvas = await decodeImageBlobToCanvas(blob);
    const extracted = extractCanvasDctWatermark(canvas);
    if (extracted.payload) {
      return {
        status: 'verified',
        method: '8×8 DCT 頻域隱形浮水印',
        payload: extracted.payload,
        confidence: extracted.confidence,
        detail: `成功從 ${extracted.sampledBlocks.toLocaleString()} 個像素頻域區塊還原簽章。`,
      };
    }
    return {
      status: 'not-found',
      method: '8×8 DCT 頻域隱形浮水印',
      payload: null,
      confidence: 0,
      detail: `已掃描 ${extracted.sampledBlocks.toLocaleString()} 個區塊，未偵測到有效頻域浮水印。`,
    };
  } catch (err) {
    return {
      status: 'error',
      method: '8×8 DCT 頻域隱形浮水印',
      payload: null,
      confidence: 0,
      detail: err instanceof Error ? `圖片解碼失敗：${err.message}` : '圖片解碼失敗。',
    };
  }
}

async function verifyVideoSignalLayer(blob: Blob): Promise<WatermarkLayerResult> {
  if (typeof document === 'undefined') {
    return {
      status: 'unsupported',
      method: '影片關鍵幀 DCT 頻域浮水印',
      payload: null,
      confidence: 0,
      detail: '目前環境不支援瀏覽器影片解碼。',
    };
  }

  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('影片載入逾時')), 10_000);
      video.onloadeddata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('無法解碼此影片格式'));
      };
      video.src = url;
    });

    const width = video.videoWidth;
    const height = video.videoHeight;
    if (width < 16 || height < 16) {
      throw new Error('影片畫面尺寸無效');
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('無法建立畫布環境');

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const sampleTimes = [0, 0.05, duration > 2.2 ? 2.0 : duration * 0.5, duration * 0.25];
    const tested = new Set<number>();

    for (const rawTime of sampleTimes) {
      const t = Math.max(0, Math.min(Math.max(0, duration - 0.02), Number(rawTime.toFixed(2))));
      if (tested.has(t)) continue;
      tested.add(t);

      if (Math.abs(video.currentTime - t) > 0.01) {
        await new Promise<void>((resolve) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            resolve();
          };
          video.addEventListener('seeked', onSeeked, { once: true });
          window.setTimeout(resolve, 1200);
          video.currentTime = t;
        });
      }

      ctx.drawImage(video, 0, 0, width, height);
      const extracted = extractCanvasDctWatermark(canvas);
      if (extracted.payload) {
        return {
          status: 'verified',
          method: '影片關鍵幀 DCT 頻域浮水印',
          payload: extracted.payload,
          confidence: extracted.confidence,
          detail: `於時間點 ${t.toFixed(2)}s 畫面（${width}×${height}）成功還原頻域簽章。`,
        };
      }
    }

    return {
      status: 'not-found',
      method: '影片關鍵幀 DCT 頻域浮水印',
      payload: null,
      confidence: 0,
      detail: '已抽樣檢查多個影片關鍵幀，未偵測到有效頻域浮水印。',
    };
  } catch (err) {
    return {
      status: 'error',
      method: '影片關鍵幀 DCT 頻域浮水印',
      payload: null,
      confidence: 0,
      detail: err instanceof Error ? `影片幀分析失敗：${err.message}` : '影片幀分析失敗。',
    };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

async function verifyAudioSignalLayer(
  bytes: Uint8Array,
): Promise<WatermarkLayerResult> {
  try {
    let channels: Float32Array[] | null = null;
    let sampleRate = 44100;

    // Fast lossless WAV path avoids browser resampling jitter
    const wavDecoded = decodePcm16WavFallback(bytes);
    if (wavDecoded) {
      channels = wavDecoded.channels;
      sampleRate = wavDecoded.sampleRate;
    } else if (typeof AudioContext !== 'undefined') {
      const ctx = new AudioContext();
      try {
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const decoded = await ctx.decodeAudioData(copy.buffer);
        sampleRate = decoded.sampleRate;
        channels = [];
        for (let ch = 0; ch < decoded.numberOfChannels; ch += 1) {
          channels.push(decoded.getChannelData(ch));
        }
      } finally {
        await ctx.close().catch(() => undefined);
      }
    }

    if (!channels) {
      return {
        status: 'unsupported',
        method: '聲學中頻擴頻浮水印',
        payload: null,
        confidence: 0,
        detail: '目前環境無法解碼此音訊格式進行頻域分析。',
      };
    }

    const extracted = extractAudioSpreadWatermark(channels, sampleRate);
    if (extracted.payload) {
      return {
        status: 'verified',
        method: '聲學中頻擴頻浮水印',
        payload: extracted.payload,
        confidence: extracted.confidence,
        detail: `成功從 ${extracted.sampledFrames} 個聲學頻域音框還原簽章（${sampleRate} Hz）。`,
      };
    }

    return {
      status: 'not-found',
      method: '聲學中頻擴頻浮水印',
      payload: null,
      confidence: 0,
      detail:
        extracted.sampledFrames < 22
          ? '音訊有效長度不足 1.1 秒或音量過低，無法完成頻域展開解碼。'
          : `已分析 ${extracted.sampledFrames} 個聲學音框，未偵測到有效擴頻浮水印。`,
    };
  } catch (err) {
    return {
      status: 'error',
      method: '聲學中頻擴頻浮水印',
      payload: null,
      confidence: 0,
      detail: err instanceof Error ? `音訊解碼失敗：${err.message}` : '音訊解碼失敗。',
    };
  }
}

async function verifyZipSignalLayer(bytes: Uint8Array): Promise<WatermarkLayerResult> {
  try {
    const JSZipModule = await import('jszip');
    const zip = await JSZipModule.default.loadAsync(bytes);
    const pngEntries = Object.values(zip.files)
      .filter((entry) => !entry.dir && entry.name.toLowerCase().endsWith('.png'))
      .sort((a, b) => a.name.localeCompare(b.name));

    if (pngEntries.length === 0) {
      return {
        status: 'unsupported',
        method: 'ZIP 內嵌圖片 DCT 頻域浮水印',
        payload: null,
        confidence: 0,
        detail: '壓縮檔內不含可分析的 PNG 圖片頁。',
      };
    }

    for (const entry of pngEntries.slice(0, 3)) {
      const pngBytes = await entry.async('uint8array');
      const copy = new Uint8Array(pngBytes.byteLength);
      copy.set(pngBytes);
      const res = await verifyImageSignalLayer(new Blob([copy.buffer], { type: 'image/png' }));
      if (res.status === 'verified') {
        return {
          ...res,
          method: 'ZIP 內嵌 PNG DCT 頻域浮水印',
          detail: `於壓縮檔內 ${entry.name} 成功還原頻域簽章。`,
        };
      }
    }

    return {
      status: 'not-found',
      method: 'ZIP 內嵌 PNG DCT 頻域浮水印',
      payload: null,
      confidence: 0,
      detail: '已檢查壓縮檔內投影片 PNG，未偵測到有效頻域浮水印。',
    };
  } catch (err) {
    return {
      status: 'error',
      method: 'ZIP 內嵌 PNG DCT 頻域浮水印',
      payload: null,
      confidence: 0,
      detail: err instanceof Error ? `壓縮檔讀取失敗：${err.message}` : '壓縮檔讀取失敗。',
    };
  }
}

/**
 * Unified Dual-Layer Forensic Verifier:
 * Inspects any File or Blob across Layer 1 (Frequency/Signal Domain) and Layer 2 (Container Metadata).
 */
export async function verifyExportedFileWatermark(
  file: Blob,
  fileName = (file as File).name || 'unknown',
  mimeType = file.type || '',
): Promise<WatermarkVerificationReport> {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = classifyMediaKind(fileName, mimeType);

  // Layer 2: Container metadata extraction
  const metaExtract = await extractContainerWatermarkMetadata(bytes, fileName, mimeType);
  const metadataLayer: WatermarkLayerResult = {
    status: metaExtract.payload ? 'verified' : 'not-found',
    method: metaExtract.method,
    payload: metaExtract.payload,
    confidence: metaExtract.payload ? 100 : 0,
    detail: metaExtract.detail,
  };

  // Layer 1: Robust frequency/signal-domain extraction
  let signalLayer: WatermarkLayerResult;
  if (kind === 'image') {
    signalLayer = await verifyImageSignalLayer(file);
  } else if (kind === 'video') {
    signalLayer = await verifyVideoSignalLayer(file);
  } else if (kind === 'audio') {
    signalLayer = await verifyAudioSignalLayer(bytes);
  } else if (kind === 'zip') {
    signalLayer = await verifyZipSignalLayer(bytes);
  } else if (kind === 'pptx') {
    signalLayer = {
      status: 'unsupported',
      method: '原生向量簡報（不具整頁光柵像素）',
      payload: null,
      confidence: 0,
      detail: '可編輯 PPTX 採原生向量物件封裝，已透過第二層 OOXML 文件核心簽章驗證。',
    };
  } else if (kind === 'pdf') {
    signalLayer = {
      status: 'unsupported',
      method: 'PDF 頁面截圖可採 DCT 驗證',
      payload: null,
      confidence: 0,
      detail: 'PDF 檔案本體已透過文件中繼簽章查驗；若為單頁截圖，直接上傳 PNG/JPG 即可觸發 DCT 頻域驗證。',
    };
  } else {
    signalLayer = {
      status: 'unsupported',
      method: '不支援的媒體格式',
      payload: null,
      confidence: 0,
      detail: '僅支援 PNG/JPG/WebP、MP4/WebM、WAV/MP3、PPTX、PDF 與 ZIP 檔案。',
    };
  }

  const hasSignal = signalLayer.status === 'verified' && signalLayer.payload !== null;
  const hasMeta = metadataLayer.status === 'verified' && metadataLayer.payload !== null;

  let verdict: WatermarkVerificationVerdict;
  if (hasSignal && hasMeta) {
    verdict = 'verified-dual';
  } else if (hasSignal) {
    verdict = 'verified-signal';
  } else if (hasMeta) {
    verdict = 'verified-metadata';
  } else {
    verdict = 'not-found';
  }

  const payload = signalLayer.payload ?? metadataLayer.payload;
  const layersConsistent =
    hasSignal && hasMeta
      ? areWatermarkPayloadsEqual(signalLayer.payload, metadataLayer.payload)
      : true;

  const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    fileName,
    fileSize: file.size,
    fileType: mimeType || getLowerExt(fileName).toUpperCase() || 'UNKNOWN',
    verdict,
    payload,
    layersConsistent,
    signalLayer,
    metadataLayer,
    elapsedMs: Math.max(1, Math.round(endedAt - startedAt)),
  };
}
