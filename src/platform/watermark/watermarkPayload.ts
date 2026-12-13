import { generateHexSuffix } from '../exportFileName';
import type { WatermarkPayload, WatermarkWorkspace } from './watermarkTypes';

export const WATERMARK_PROTOCOL_VERSION = 1;
/** 11-byte (88-bit) compact binary forensic packet */
export const WATERMARK_PACKET_BYTES = 11;
export const WATERMARK_PACKET_BITS = WATERMARK_PACKET_BYTES * 8;

const MAGIC_BYTE_0 = 0xca;
const MAGIC_BYTE_1 = 0x57; // 'W'
const KEYED_CRC_SEED = 0x5a3c;
const KEYED_CRC_XOR_OUT = 0xc457;
const METADATA_TAG_PREFIX = 'CAWM1.';

const WORKSPACE_TO_CODE: Record<WatermarkWorkspace, number> = {
  photo: 1,
  sticker: 2,
  video: 3,
  audio: 4,
  slides: 5,
};

const CODE_TO_WORKSPACE: Record<number, WatermarkWorkspace | undefined> = {
  1: 'photo',
  2: 'sticker',
  3: 'video',
  4: 'audio',
  5: 'slides',
};

export const WORKSPACE_LABELS_ZH: Record<WatermarkWorkspace, string> = {
  photo: '修圖工作室',
  sticker: '去背貼圖',
  video: '影片剪輯',
  audio: '音樂剪輯',
  slides: '簡報工作室',
};

/**
 * Domain-separated keyed CRC-16/CCITT over packet bytes [0..8].
 * Combined with 16-bit magic header + version/workspace bounds, random false-positive
 * probability is < 4e-12 (less than 1 in 250 billion).
 */
export function computeKeyedCrc16(bytes: Uint8Array, length = bytes.length): number {
  let crc = KEYED_CRC_SEED;
  for (let i = 0; i < length; i += 1) {
    crc ^= bytes[i] << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return (crc ^ KEYED_CRC_XOR_OUT) & 0xffff;
}

export function normalizeHexId(raw?: string): string {
  if (raw) {
    const cleaned = raw.trim().toLowerCase().replace(/[^0-9a-f]/g, '');
    if (cleaned.length >= 4) {
      return cleaned.slice(0, 4);
    }
  }
  return generateHexSuffix(4);
}

export function createWatermarkPayload(
  workspace: WatermarkWorkspace,
  hexId?: string,
  timestampMs: number = Date.now(),
): WatermarkPayload {
  return {
    version: WATERMARK_PROTOCOL_VERSION,
    workspace,
    timestampSec: Math.max(0, Math.floor(timestampMs / 1000)) >>> 0,
    hexId: normalizeHexId(hexId),
  };
}

/**
 * Encodes WatermarkPayload into an 11-byte (88-bit) big-endian forensic packet:
 *   [0..1]  Magic 0xCA 0x57
 *   [2]     (version << 4) | workspaceCode
 *   [3..6]  timestampSec (uint32 BE)
 *   [7..8]  hexId (uint16 BE)
 *   [9..10] Keyed CRC-16/CCITT (uint16 BE)
 */
export function encodeWatermarkPacket(payload: WatermarkPayload): Uint8Array {
  const bytes = new Uint8Array(WATERMARK_PACKET_BYTES);
  const hexNumeric = Number.parseInt(normalizeHexId(payload.hexId), 16) & 0xffff;
  const ts = Math.max(0, Math.floor(payload.timestampSec)) >>> 0;
  const wsCode = WORKSPACE_TO_CODE[payload.workspace] & 0x0f;
  const ver = (payload.version || WATERMARK_PROTOCOL_VERSION) & 0x0f;

  bytes[0] = MAGIC_BYTE_0;
  bytes[1] = MAGIC_BYTE_1;
  bytes[2] = (ver << 4) | wsCode;
  bytes[3] = (ts >>> 24) & 0xff;
  bytes[4] = (ts >>> 16) & 0xff;
  bytes[5] = (ts >>> 8) & 0xff;
  bytes[6] = ts & 0xff;
  bytes[7] = (hexNumeric >>> 8) & 0xff;
  bytes[8] = hexNumeric & 0xff;

  const crc = computeKeyedCrc16(bytes, 9);
  bytes[9] = (crc >>> 8) & 0xff;
  bytes[10] = crc & 0xff;

  return bytes;
}

export function decodeWatermarkPacket(bytes: Uint8Array): WatermarkPayload | null {
  if (bytes.length !== WATERMARK_PACKET_BYTES) return null;
  if (bytes[0] !== MAGIC_BYTE_0 || bytes[1] !== MAGIC_BYTE_1) return null;

  const expectedCrc = computeKeyedCrc16(bytes, 9);
  const actualCrc = ((bytes[9] << 8) | bytes[10]) & 0xffff;
  if (expectedCrc !== actualCrc) return null;

  const version = (bytes[2] >>> 4) & 0x0f;
  const wsCode = bytes[2] & 0x0f;
  const workspace = CODE_TO_WORKSPACE[wsCode];
  if (version !== WATERMARK_PROTOCOL_VERSION || !workspace) return null;

  const timestampSec =
    (((bytes[3] << 24) >>> 0) | (bytes[4] << 16) | (bytes[5] << 8) | bytes[6]) >>> 0;

  // Guard against degenerate zero timestamps while permitting tests back to 2020-01-01
  if (timestampSec < 1_577_836_800 || timestampSec > 4_102_444_800) {
    return null;
  }

  const hexNumeric = ((bytes[7] << 8) | bytes[8]) & 0xffff;
  const hexId = hexNumeric.toString(16).padStart(4, '0');

  return {
    version,
    workspace,
    timestampSec,
    hexId,
  };
}

export function packetToBits(bytes: Uint8Array): Uint8Array {
  const bits = new Uint8Array(bytes.length * 8);
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    for (let bit = 0; bit < 8; bit += 1) {
      bits[i * 8 + bit] = (b >>> (7 - bit)) & 1;
    }
  }
  return bits;
}

export function bitsToPacket(bits: Uint8Array): Uint8Array {
  const byteCount = Math.floor(bits.length / 8);
  const bytes = new Uint8Array(byteCount);
  for (let i = 0; i < byteCount; i += 1) {
    let val = 0;
    for (let bit = 0; bit < 8; bit += 1) {
      val = (val << 1) | (bits[i * 8 + bit] ? 1 : 0);
    }
    bytes[i] = val;
  }
  return bytes;
}

/**
 * Encodes WatermarkPayload as a compact 28-char pure ASCII signed metadata tag:
 *   "CAWM1.<22-hex-chars>"
 */
export function encodeWatermarkMetadataTag(payload: WatermarkPayload): string {
  const bytes = encodeWatermarkPacket(payload);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `${METADATA_TAG_PREFIX}${hex}`;
}

export function decodeWatermarkMetadataTag(tag: string): WatermarkPayload | null {
  const match = /CAWM1\.([0-9a-fA-F]{22})/.exec(tag);
  if (!match) return null;
  const hex = match[1].toLowerCase();
  const bytes = new Uint8Array(WATERMARK_PACKET_BYTES);
  for (let i = 0; i < WATERMARK_PACKET_BYTES; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return decodeWatermarkPacket(bytes);
}

/**
 * Scans an arbitrary byte buffer for a valid ASCII "CAWM1.<22-hex>" metadata signature.
 * Safe for binary containers (PNG, WAV, MP3, MP4, WebM, PDF, ZIP/PPTX).
 */
export function findWatermarkTagInBytes(data: Uint8Array): WatermarkPayload | null {
  // Prefix bytes for "CAWM1." = [0x43, 0x41, 0x57, 0x4D, 0x31, 0x2E]
  const totalLen = 28;
  if (data.length < totalLen) return null;

  const limit = data.length - totalLen;
  for (let i = 0; i <= limit; i += 1) {
    if (
      data[i] === 0x43 &&
      data[i + 1] === 0x41 &&
      data[i + 2] === 0x57 &&
      data[i + 3] === 0x4d &&
      data[i + 4] === 0x31 &&
      data[i + 5] === 0x2e
    ) {
      let tag = METADATA_TAG_PREFIX;
      let validHex = true;
      for (let j = 6; j < totalLen; j += 1) {
        const c = data[i + j];
        const isHex =
          (c >= 0x30 && c <= 0x39) ||
          (c >= 0x61 && c <= 0x66) ||
          (c >= 0x41 && c <= 0x46);
        if (!isHex) {
          validHex = false;
          break;
        }
        tag += String.fromCharCode(c);
      }
      if (validHex) {
        const parsed = decodeWatermarkMetadataTag(tag);
        if (parsed) return parsed;
      }
    }
  }
  return null;
}

export function areWatermarkPayloadsEqual(
  a: WatermarkPayload | null,
  b: WatermarkPayload | null,
): boolean {
  if (!a || !b) return false;
  return (
    a.version === b.version &&
    a.workspace === b.workspace &&
    a.timestampSec === b.timestampSec &&
    a.hexId === b.hexId
  );
}
