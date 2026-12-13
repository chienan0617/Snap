import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { encodeAudioBufferToWav } from '../../../features/audio/engine/wavEncoder';
import {
  areWatermarkPayloadsEqual,
  buildMp4WatermarkFreeBox,
  buildWebmWatermarkVoidElement,
  createWatermarkPayload,
  embedAudioSpreadWatermark,
  embedJpegWatermarkBytes,
  embedMp3WatermarkBytes,
  embedMp4WatermarkBytes,
  embedPngWatermarkBytes,
  embedWavWatermarkBuffer,
  encodeWatermarkMetadataTag,
  extractContainerWatermarkMetadata,
  verifyExportedFileWatermark,
} from '../index';

function buildMinimalValidPng(): Uint8Array {
  // Minimal valid PNG: 8-byte signature + IHDR (13B) + empty IEND
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  const ihdr = [
    0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137,
  ];
  const iend = [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];
  return new Uint8Array([...sig, ...ihdr, ...iend]);
}

describe('containerMetadata Layer 2 encoders & unified multi-format verifier', () => {
  const payload = createWatermarkPayload('photo', 'e29a', Date.UTC(2026, 11, 13, 11, 0, 0));

  it('embeds and extracts PNG tEXt chunk placed cleanly before IEND', async () => {
    const png = buildMinimalValidPng();
    const tagged = embedPngWatermarkBytes(png, payload);

    // Verify trailing 12 bytes remain exact IEND chunk
    const tail = tagged.subarray(tagged.length - 12);
    expect(String.fromCharCode(tail[4], tail[5], tail[6], tail[7])).toBe('IEND');

    const extracted = await extractContainerWatermarkMetadata(tagged, 'out.png', 'image/png');
    expect(areWatermarkPayloadsEqual(extracted.payload, payload)).toBe(true);
  });

  it('embeds and extracts JPEG COM segment after SOI marker', async () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xd9]);
    const tagged = embedJpegWatermarkBytes(fakeJpeg, payload);
    expect(tagged[0]).toBe(0xff);
    expect(tagged[1]).toBe(0xd8);
    expect(tagged[2]).toBe(0xff);
    expect(tagged[3]).toBe(0xfe);

    const extracted = await extractContainerWatermarkMetadata(tagged, 'out.jpg', 'image/jpeg');
    expect(areWatermarkPayloadsEqual(extracted.payload, payload)).toBe(true);
  });

  it('embeds and extracts WAV RIFF INFO chunk with valid RIFF size and dual-layer WAV verification', async () => {
    const sampleRate = 44100;
    const length = Math.floor(sampleRate * 3.0);
    const left = new Float32Array(length);
    for (let n = 0; n < length; n += 1) {
      const t = n / sampleRate;
      left[n] =
        0.25 * Math.sin(2 * Math.PI * 330 * t) + 0.15 * Math.sin(2 * Math.PI * 660 * t);
    }

    const audioPayload = createWatermarkPayload('audio', '41bc', Date.UTC(2026, 11, 13, 11, 10, 0));
    embedAudioSpreadWatermark([left], sampleRate, audioPayload);

    const wavRaw = encodeAudioBufferToWav({
      numberOfChannels: 1,
      sampleRate,
      length,
      duration: length / sampleRate,
      getChannelData: () => left,
    });
    const wavTagged = embedWavWatermarkBuffer(wavRaw, audioPayload);

    // Check RIFF header size matches exact total length - 8
    const view = new DataView(wavTagged);
    expect(view.getUint32(4, true)).toBe(wavTagged.byteLength - 8);

    // Run full dual-layer verifier (both Layer 1 acoustic spread + Layer 2 RIFF INFO)
    const report = await verifyExportedFileWatermark(
      new Blob([wavTagged], { type: 'audio/wav' }),
      'mix-41bc.wav',
      'audio/wav',
    );
    expect(report.verdict).toBe('verified-dual');
    expect(report.layersConsistent).toBe(true);
    expect(report.signalLayer.status).toBe('verified');
    expect(report.metadataLayer.status).toBe('verified');
    expect(areWatermarkPayloadsEqual(report.payload, audioPayload)).toBe(true);
  });

  it('embeds and extracts MP3 ID3v2.3 TXXX header cleanly', async () => {
    const mp3Payload = createWatermarkPayload('audio', '88aa', Date.UTC(2026, 11, 13, 11, 15, 0));
    const fakeMp3 = new Uint8Array([0xff, 0xfb, 0x90, 0x64, 0x00, 0x11, 0x22, 0x33]);
    const tagged = embedMp3WatermarkBytes(fakeMp3, mp3Payload);
    expect(String.fromCharCode(tagged[0], tagged[1], tagged[2])).toBe('ID3');
    expect(tagged[3]).toBe(3); // ID3v2.3

    const extracted = await extractContainerWatermarkMetadata(tagged, 'song.mp3', 'audio/mpeg');
    expect(areWatermarkPayloadsEqual(extracted.payload, mp3Payload)).toBe(true);
  });

  it('embeds and extracts MP4 free box and WebM EBML Void element', async () => {
    const videoPayload = createWatermarkPayload('video', 'c0de', Date.UTC(2026, 11, 13, 11, 20, 0));
    const fakeMp4 = new Uint8Array([0, 0, 0, 12, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    const taggedMp4 = embedMp4WatermarkBytes(fakeMp4, videoPayload);

    const freeBox = buildMp4WatermarkFreeBox(videoPayload);
    expect(String.fromCharCode(freeBox[4], freeBox[5], freeBox[6], freeBox[7])).toBe('free');

    const mp4Extracted = await extractContainerWatermarkMetadata(taggedMp4, 'clip.mp4', 'video/mp4');
    expect(areWatermarkPayloadsEqual(mp4Extracted.payload, videoPayload)).toBe(true);

    const voidElem = buildWebmWatermarkVoidElement(videoPayload);
    expect(voidElem[0]).toBe(0xec);
    const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...voidElem]);
    const webmExtracted = await extractContainerWatermarkMetadata(
      webmBytes,
      'clip.webm',
      'video/webm',
    );
    expect(areWatermarkPayloadsEqual(webmExtracted.payload, videoPayload)).toBe(true);
  });

  it('extracts DEFLATE-compressed PPTX docProps/core.xml watermark via unified verifier', async () => {
    const slidesPayload = createWatermarkPayload('slides', 'd3f1', Date.UTC(2026, 11, 13, 11, 30, 0));
    const tag = encodeWatermarkMetadataTag(slidesPayload);

    const zip = new JSZip();
    zip.file(
      'docProps/core.xml',
      `<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties><dc:title>Demo</dc:title><dc:subject>${tag}</dc:subject></cp:coreProperties>`,
    );
    const pptxBytes = await zip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
    });

    const copy = new Uint8Array(pptxBytes.byteLength);
    copy.set(pptxBytes);
    const report = await verifyExportedFileWatermark(
      new Blob([copy.buffer], {
        type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      }),
      'deck-d3f1.pptx',
    );
    expect(report.verdict).toBe('verified-metadata');
    expect(report.metadataLayer.status).toBe('verified');
    expect(areWatermarkPayloadsEqual(report.payload, slidesPayload)).toBe(true);
  });
});
