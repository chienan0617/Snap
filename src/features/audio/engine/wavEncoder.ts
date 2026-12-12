import type { AudioBufferLike } from '../types/audio.types';

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/**
 * Zero-dependency 16-bit Signed Little-Endian Interleaved PCM RIFF/WAVE encoder.
 * Supports mono and stereo (or multi-channel) AudioBuffers safely, mapping NaN samples to 0.
 */
export function encodeAudioBufferToWav(buffer: AudioBufferLike): ArrayBuffer {
  const numChannels = Math.max(1, Math.floor(buffer.numberOfChannels));
  const sampleRate = Math.max(8000, Math.round(buffer.sampleRate || 44100));
  const numFrames = Math.max(0, Math.floor(buffer.length));
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;
  const headerSize = 44;

  const output = new ArrayBuffer(headerSize + dataSize);
  const view = new DataView(output);

  // RIFF chunk descriptor
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');

  // fmt sub-chunk
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM sub-chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // data sub-chunk
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch += 1) {
    channels.push(buffer.getChannelData(ch));
  }

  let byteOffset = headerSize;
  for (let frame = 0; frame < numFrames; frame += 1) {
    for (let ch = 0; ch < numChannels; ch += 1) {
      const raw = channels[ch][frame];
      const clamped = Number.isFinite(raw) ? Math.max(-1, Math.min(1, raw)) : 0;
      const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
      view.setInt16(byteOffset, Math.max(-32768, Math.min(32767, int16)), true);
      byteOffset += 2;
    }
  }

  return output;
}
