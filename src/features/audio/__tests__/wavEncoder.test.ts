import { describe, expect, it } from 'vitest';
import { encodeAudioBufferToWav } from '../engine/wavEncoder';
import type { AudioBufferLike } from '../types/audio.types';

function makeStubBuffer(channels: Float32Array[], sampleRate = 44100): AudioBufferLike {
  const length = channels[0]?.length ?? 0;
  return {
    sampleRate,
    length,
    duration: length / sampleRate,
    numberOfChannels: channels.length,
    getChannelData: (ch: number) => channels[ch],
  };
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

describe('wavEncoder', () => {
  it('writes valid 44-byte RIFF/WAVE header and exact byte length for stereo PCM', () => {
    const left = new Float32Array([0, 1.0, -1.0, 0.5]);
    const right = new Float32Array([-0.5, 1.5, -1.5, Number.NaN]);
    const wav = encodeAudioBufferToWav(makeStubBuffer([left, right], 44100));

    expect(wav.byteLength).toBe(44 + 4 * 2 * 2);

    const view = new DataView(wav);
    expect(readAscii(view, 0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + 16);
    expect(readAscii(view, 8, 4)).toBe('WAVE');
    expect(readAscii(view, 12, 4)).toBe('fmt ');
    expect(view.getUint32(16, true)).toBe(16);
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(2); // Stereo
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint32(28, true)).toBe(44100 * 4);
    expect(view.getUint16(32, true)).toBe(4);
    expect(view.getUint16(34, true)).toBe(16);
    expect(readAscii(view, 36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(16);

    // Frame 0: L=0, R=-0.5
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(-16384);

    // Frame 1: L=1.0 -> 32767, R=1.5 clamped -> 32767
    expect(view.getInt16(48, true)).toBe(32767);
    expect(view.getInt16(50, true)).toBe(32767);

    // Frame 2: L=-1.0 -> -32768, R=-1.5 clamped -> -32768
    expect(view.getInt16(52, true)).toBe(-32768);
    expect(view.getInt16(54, true)).toBe(-32768);

    // Frame 3: L=0.5 -> ~16384, R=NaN -> 0
    expect(view.getInt16(56, true)).toBe(16384);
    expect(view.getInt16(58, true)).toBe(0);
  });

  it('supports mono buffers cleanly', () => {
    const mono = new Float32Array([0.25, -0.25]);
    const wav = encodeAudioBufferToWav(makeStubBuffer([mono], 48000));
    expect(wav.byteLength).toBe(44 + 2 * 1 * 2);

    const view = new DataView(wav);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(48000);
  });
});
