import { describe, expect, it } from 'vitest';
import {
  areWatermarkPayloadsEqual,
  bitsToPacket,
  createWatermarkPayload,
  decodeWatermarkMetadataTag,
  decodeWatermarkPacket,
  encodeWatermarkMetadataTag,
  encodeWatermarkPacket,
  findWatermarkTagInBytes,
  packetToBits,
  WATERMARK_PACKET_BITS,
  WATERMARK_PACKET_BYTES,
  type WatermarkWorkspace,
} from '../index';

describe('watermarkPayload binary forensic packet & CRC-16 codec', () => {
  const workspaces: WatermarkWorkspace[] = ['photo', 'sticker', 'video', 'audio', 'slides'];

  it('round-trips all 5 workspaces cleanly through 11-byte packet and 88-bit array', () => {
    const fixedMs = Date.UTC(2026, 11, 13, 9, 45, 30);
    for (const ws of workspaces) {
      const payload = createWatermarkPayload(ws, 'a3f9', fixedMs);
      const packet = encodeWatermarkPacket(payload);
      expect(packet.byteLength).toBe(WATERMARK_PACKET_BYTES);

      const bits = packetToBits(packet);
      expect(bits.length).toBe(WATERMARK_PACKET_BITS);

      const decoded = decodeWatermarkPacket(bitsToPacket(bits));
      expect(decoded).not.toBeNull();
      expect(areWatermarkPayloadsEqual(decoded, payload)).toBe(true);
      expect(decoded?.hexId).toBe('a3f9');
      expect(decoded?.workspace).toBe(ws);
    }
  });

  it('rejects any single-bit corruption across all 88 bits via keyed CRC-16', () => {
    const payload = createWatermarkPayload('video', '004f', Date.UTC(2026, 5, 1, 12, 0, 0));
    const packet = encodeWatermarkPacket(payload);

    for (let byteIdx = 0; byteIdx < packet.length; byteIdx += 1) {
      for (let bit = 0; bit < 8; bit += 1) {
        const corrupted = new Uint8Array(packet);
        corrupted[byteIdx] ^= 1 << bit;
        expect(decodeWatermarkPacket(corrupted)).toBeNull();
      }
    }
  });

  it('produces zero false positives across 2,000 pseudorandom 11-byte buffers', () => {
    let seed = 0x12345678;
    const buf = new Uint8Array(WATERMARK_PACKET_BYTES);
    for (let trial = 0; trial < 2000; trial += 1) {
      for (let i = 0; i < buf.length; i += 1) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        buf[i] = (seed >>> 24) & 0xff;
      }
      expect(decodeWatermarkPacket(buf)).toBeNull();
    }
  });

  it('encodes, decodes, and scans ASCII CAWM1 metadata tags embedded in arbitrary binary blobs', () => {
    const payload = createWatermarkPayload('slides', '7c2e', Date.UTC(2026, 8, 20, 15, 30, 0));
    const tag = encodeWatermarkMetadataTag(payload);
    expect(tag).toMatch(/^CAWM1\.[0-9a-f]{22}$/);

    const parsed = decodeWatermarkMetadataTag(`subject: ${tag} end`);
    expect(areWatermarkPayloadsEqual(parsed, payload)).toBe(true);

    const enc = new TextEncoder().encode(tag);
    const wrapped = new Uint8Array(64 + enc.length + 32);
    wrapped.fill(0x55);
    wrapped.set(enc, 64);

    const scanned = findWatermarkTagInBytes(wrapped);
    expect(areWatermarkPayloadsEqual(scanned, payload)).toBe(true);
  });
});
