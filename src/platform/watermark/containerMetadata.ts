import {
  decodeWatermarkMetadataTag,
  encodeWatermarkMetadataTag,
  findWatermarkTagInBytes,
} from './watermarkPayload';
import type { WatermarkPayload } from './watermarkTypes';

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder('utf-8', { fatal: false });
const WATERMARK_KEYWORD = 'CAStudioWM';

/** Standard IEEE 802.3 CRC-32 lookup table (required for spec-compliant PNG chunks). */
const CRC32_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const part of parts) {
    total += part.byteLength;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function hasPrefix(bytes: Uint8Array, prefix: Uint8Array): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[i] !== prefix[i]) return false;
  }
  return true;
}

/**
 * Inserts a spec-compliant PNG `tEXt` ancillary chunk (`CAStudioWM\0CAWM1.<hex>`)
 * immediately before the `IEND` chunk.
 */
export function embedPngWatermarkBytes(
  pngBytes: Uint8Array,
  payload: WatermarkPayload,
): Uint8Array {
  if (!hasPrefix(pngBytes, PNG_SIGNATURE)) return pngBytes;

  const tag = encodeWatermarkMetadataTag(payload);
  const keywordBytes = TEXT_ENCODER.encode(WATERMARK_KEYWORD);
  const tagBytes = TEXT_ENCODER.encode(tag);
  const chunkData = new Uint8Array(keywordBytes.length + 1 + tagBytes.length);
  chunkData.set(keywordBytes, 0);
  chunkData[keywordBytes.length] = 0x00;
  chunkData.set(tagBytes, keywordBytes.length + 1);

  const typeAndData = new Uint8Array(4 + chunkData.length);
  typeAndData.set(TEXT_ENCODER.encode('tEXt'), 0);
  typeAndData.set(chunkData, 4);

  const chunk = new Uint8Array(12 + chunkData.length);
  const chunkView = new DataView(chunk.buffer);
  chunkView.setUint32(0, chunkData.length, false);
  chunk.set(typeAndData, 4);
  chunkView.setUint32(4 + typeAndData.length, crc32(typeAndData), false);

  // Locate IEND chunk by walking PNG chunk boundaries cleanly
  const view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
  let offset = 8;
  let insertOffset = pngBytes.length;

  while (offset + 12 <= pngBytes.length) {
    const chunkLen = view.getUint32(offset, false);
    const isIend =
      pngBytes[offset + 4] === 0x49 &&
      pngBytes[offset + 5] === 0x45 &&
      pngBytes[offset + 6] === 0x4e &&
      pngBytes[offset + 7] === 0x44;
    if (isIend) {
      insertOffset = offset;
      break;
    }
    const next = offset + 12 + chunkLen;
    if (next > pngBytes.length || next <= offset) break;
    offset = next;
  }

  return concatBytes([
    pngBytes.subarray(0, insertOffset),
    chunk,
    pngBytes.subarray(insertOffset),
  ]);
}

export async function embedPngWatermarkBlob(
  pngBlob: Blob,
  payload: WatermarkPayload,
): Promise<Blob> {
  const bytes = new Uint8Array(await pngBlob.arrayBuffer());
  const next = embedPngWatermarkBytes(bytes, payload);
  return new Blob([toArrayBuffer(next)], { type: pngBlob.type || 'image/png' });
}

/**
 * Inserts a spec-compliant JPEG `COM` (0xFF 0xFE) comment segment right after `SOI` (0xFF 0xD8).
 */
export function embedJpegWatermarkBytes(
  jpegBytes: Uint8Array,
  payload: WatermarkPayload,
): Uint8Array {
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    return jpegBytes;
  }
  const tagBytes = TEXT_ENCODER.encode(encodeWatermarkMetadataTag(payload));
  const segLen = tagBytes.length + 2;
  const segment = new Uint8Array(2 + segLen);
  segment[0] = 0xff;
  segment[1] = 0xfe;
  segment[2] = (segLen >>> 8) & 0xff;
  segment[3] = segLen & 0xff;
  segment.set(tagBytes, 4);

  return concatBytes([jpegBytes.subarray(0, 2), segment, jpegBytes.subarray(2)]);
}

/**
 * Appends a spec-compliant RIFF `LIST` -> `INFO` -> `ICMT` comment chunk to a WAV buffer
 * and updates the RIFF header size cleanly.
 */
export function embedWavWatermarkBuffer(
  wavBuffer: ArrayBuffer,
  payload: WatermarkPayload,
): ArrayBuffer {
  const wavBytes = new Uint8Array(wavBuffer);
  if (
    wavBytes.length < 44 ||
    wavBytes[0] !== 0x52 || // R
    wavBytes[1] !== 0x49 || // I
    wavBytes[2] !== 0x46 || // F
    wavBytes[3] !== 0x46 // F
  ) {
    return wavBuffer;
  }

  const tagBytes = TEXT_ENCODER.encode(`${encodeWatermarkMetadataTag(payload)}\0`);
  const paddedTagLen = tagBytes.length + (tagBytes.length % 2);
  // LIST chunk payload: 'INFO' (4) + 'ICMT' (4) + size (4) + paddedTagLen
  const listPayloadSize = 4 + 8 + paddedTagLen;
  const listChunk = new Uint8Array(8 + listPayloadSize);
  const listView = new DataView(listChunk.buffer);

  listChunk.set(TEXT_ENCODER.encode('LIST'), 0);
  listView.setUint32(4, listPayloadSize, true);
  listChunk.set(TEXT_ENCODER.encode('INFO'), 8);
  listChunk.set(TEXT_ENCODER.encode('ICMT'), 12);
  listView.setUint32(16, tagBytes.length, true);
  listChunk.set(tagBytes, 20);

  const needsPadBefore = wavBytes.length % 2 === 1;
  const padByte = needsPadBefore ? new Uint8Array([0]) : new Uint8Array(0);
  const merged = concatBytes([wavBytes, padByte, listChunk]);
  const outView = new DataView(merged.buffer);
  outView.setUint32(4, merged.byteLength - 8, true);

  return toArrayBuffer(merged);
}

/**
 * Prepends a spec-compliant ID3v2.3 header containing a `TXXX` user-defined text frame
 * (`CAStudioWM\0CAWM1.<hex>`) to an MP3 byte stream.
 */
export function embedMp3WatermarkBytes(
  mp3Bytes: Uint8Array,
  payload: WatermarkPayload,
): Uint8Array {
  const descBytes = TEXT_ENCODER.encode(WATERMARK_KEYWORD);
  const valBytes = TEXT_ENCODER.encode(encodeWatermarkMetadataTag(payload));
  // TXXX frame body: encoding (0x00 ISO-8859-1) + desc + 0x00 + value
  const frameBodyLen = 1 + descBytes.length + 1 + valBytes.length;
  const frame = new Uint8Array(10 + frameBodyLen);
  const frameView = new DataView(frame.buffer);

  frame.set(TEXT_ENCODER.encode('TXXX'), 0);
  frameView.setUint32(4, frameBodyLen, false);
  frameView.setUint16(8, 0, false); // flags
  frame[10] = 0x00; // ISO-8859-1
  frame.set(descBytes, 11);
  frame[11 + descBytes.length] = 0x00;
  frame.set(valBytes, 12 + descBytes.length);

  // ID3v2.3 10-byte header with 28-bit synchsafe size
  const header = new Uint8Array(10);
  const tagSize = frame.length;
  header[0] = 0x49; // 'I'
  header[1] = 0x44; // 'D'
  header[2] = 0x33; // '3'
  header[3] = 0x03; // v2.3
  header[4] = 0x00;
  header[5] = 0x00;
  header[6] = (tagSize >>> 21) & 0x7f;
  header[7] = (tagSize >>> 14) & 0x7f;
  header[8] = (tagSize >>> 7) & 0x7f;
  header[9] = tagSize & 0x7f;

  return concatBytes([header, frame, mp3Bytes]);
}

export async function embedMp3WatermarkBlob(
  mp3Blob: Blob,
  payload: WatermarkPayload,
): Promise<Blob> {
  const bytes = new Uint8Array(await mp3Blob.arrayBuffer());
  const next = embedMp3WatermarkBytes(bytes, payload);
  return new Blob([toArrayBuffer(next)], { type: mp3Blob.type || 'audio/mpeg' });
}

/**
 * Builds a spec-compliant ISO BMFF `free` box carrying the signed watermark tag.
 * Safe to append at the end of any MP4 file without shifting `moov`/`mdat` chunk offsets.
 */
export function buildMp4WatermarkFreeBox(payload: WatermarkPayload): Uint8Array {
  const tagBytes = TEXT_ENCODER.encode(encodeWatermarkMetadataTag(payload));
  const boxSize = 8 + tagBytes.length;
  const box = new Uint8Array(boxSize);
  const view = new DataView(box.buffer);
  view.setUint32(0, boxSize, false);
  box.set(TEXT_ENCODER.encode('free'), 4);
  box.set(tagBytes, 8);
  return box;
}

export function embedMp4WatermarkBytes(
  mp4Bytes: Uint8Array,
  payload: WatermarkPayload,
): Uint8Array {
  return concatBytes([mp4Bytes, buildMp4WatermarkFreeBox(payload)]);
}

export async function embedMp4WatermarkBlob(
  mp4Blob: Blob,
  payload: WatermarkPayload,
): Promise<Blob> {
  const box = buildMp4WatermarkFreeBox(payload);
  return new Blob([mp4Blob, toArrayBuffer(box)], { type: mp4Blob.type || 'video/mp4' });
}

/**
 * Builds a spec-compliant EBML `Void` element (0xEC + 1-byte VINT size + ASCII tag)
 * safe to append at the end of any WebM/Matroska container.
 */
export function buildWebmWatermarkVoidElement(payload: WatermarkPayload): Uint8Array {
  const tagBytes = TEXT_ENCODER.encode(encodeWatermarkMetadataTag(payload));
  const elem = new Uint8Array(2 + tagBytes.length);
  elem[0] = 0xec; // EBML Void element ID
  elem[1] = 0x80 | tagBytes.length; // 1-byte VINT size (tagBytes.length === 28 < 127)
  elem.set(tagBytes, 2);
  return elem;
}

export async function embedWebmWatermarkBlob(
  webmBlob: Blob,
  payload: WatermarkPayload,
): Promise<Blob> {
  const elem = buildWebmWatermarkVoidElement(payload);
  return new Blob([webmBlob, toArrayBuffer(elem)], { type: webmBlob.type || 'video/webm' });
}

export interface ContainerMetadataExtraction {
  payload: WatermarkPayload | null;
  method: string;
  detail: string;
}

function isZipHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function describeContainerMethod(fileName: string, mimeType: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.png') || mimeType === 'image/png') return 'PNG tEXt 簽章區塊';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || mimeType === 'image/jpeg') {
    return 'JPEG COM 中繼簽章';
  }
  if (lower.endsWith('.wav') || mimeType.includes('wav')) return 'WAV RIFF INFO 簽章區塊';
  if (lower.endsWith('.mp3') || mimeType === 'audio/mpeg') return 'MP3 ID3v2 TXXX 簽章標籤';
  if (lower.endsWith('.mp4') || mimeType.includes('mp4')) return 'MP4 ISO BMFF 簽章盒';
  if (lower.endsWith('.webm') || mimeType.includes('webm')) return 'WebM EBML 簽章元素';
  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') return 'PDF 文件中繼簽章';
  if (lower.endsWith('.pptx')) return 'PPTX OOXML 文件屬性簽章';
  if (lower.endsWith('.zip')) return 'ZIP 壓縮檔註解與內嵌簽章';
  return '容器簽章中繼資料';
}

/**
 * Extracts Layer 2 container metadata watermark from any supported exported file buffer.
 * Handles both raw container signatures and DEFLATE-compressed OOXML/ZIP entries (`docProps/core.xml`).
 */
export async function extractContainerWatermarkMetadata(
  bytes: Uint8Array,
  fileName = '',
  mimeType = '',
): Promise<ContainerMetadataExtraction> {
  const method = describeContainerMethod(fileName, mimeType);

  // Fast path: raw container bytes (PNG tEXt, JPEG COM, WAV INFO, MP3 ID3v2, MP4 free, WebM Void, PDF Info, ZIP comment)
  const direct = findWatermarkTagInBytes(bytes);
  if (direct) {
    return {
      payload: direct,
      method,
      detail: `成功讀取並驗證 ${method}（CRC-16 校驗通過）。`,
    };
  }

  // Deep path for ZIP-based containers (.pptx / .zip) where OOXML metadata is DEFLATE-compressed
  if (isZipHeader(bytes)) {
    try {
      const JSZipModule = await import('jszip');
      const zip = await JSZipModule.default.loadAsync(bytes);

      const coreXml = zip.file('docProps/core.xml');
      if (coreXml) {
        const xmlText = await coreXml.async('string');
        const fromXml = decodeWatermarkMetadataTag(xmlText);
        if (fromXml) {
          return {
            payload: fromXml,
            method: 'PPTX OOXML 核心屬性簽章',
            detail: '成功於 docProps/core.xml 驗證 CA Studio 簽章標籤。',
          };
        }
      }

      // Also inspect first PNG inside PNG-ZIP archive if outer ZIP comment was stripped
      const pngEntry = Object.values(zip.files).find(
        (entry) => !entry.dir && entry.name.toLowerCase().endsWith('.png'),
      );
      if (pngEntry) {
        const pngBytes = await pngEntry.async('uint8array');
        const fromInnerPng = findWatermarkTagInBytes(pngBytes);
        if (fromInnerPng) {
          return {
            payload: fromInnerPng,
            method: 'ZIP 內嵌 PNG tEXt 簽章',
            detail: `成功於壓縮檔內 ${pngEntry.name} 讀取簽章區塊。`,
          };
        }
      }
    } catch {
      // Ignore malformed zip structures gracefully
    }
  }

  // Check UTF-8 decoded fallback for text-based containers
  if (bytes.length <= 2_000_000) {
    const asText = TEXT_DECODER.decode(bytes);
    const fromText = decodeWatermarkMetadataTag(asText);
    if (fromText) {
      return {
        payload: fromText,
        method,
        detail: `成功驗證 ${method}。`,
      };
    }
  }

  return {
    payload: null,
    method,
    detail: '未在此檔案容器中偵測到 CA Studio 簽章中繼資料（可能經社群平台轉存清除）。',
  };
}
