import { describe, expect, it } from 'vitest';
import { BUILTIN_BGM_CATALOG } from '../constants/videoConfig';
import {
  generateBuiltinAudioWavBlob,
  generateBuiltinAudioWavFile,
} from '../engine/builtinAudioSynth';

describe('builtinAudioSynth', () => {
  it('synthesizes valid RIFF/WAVE PCM audio files for every built-in BGM and SFX preset', async () => {
    expect(BUILTIN_BGM_CATALOG.length).toBeGreaterThanOrEqual(7);

    for (const item of BUILTIN_BGM_CATALOG) {
      const blob = generateBuiltinAudioWavBlob(item.id);
      expect(blob.type).toBe('audio/wav');
      expect(blob.size).toBeGreaterThan(44);

      const buf = await blob.arrayBuffer();
      const header = new TextDecoder().decode(new Uint8Array(buf, 0, 4));
      const wave = new TextDecoder().decode(new Uint8Array(buf, 8, 4));
      expect(header).toBe('RIFF');
      expect(wave).toBe('WAVE');
    }
  });

  it('returns a named WAV File ready for OPFS import', () => {
    const file = generateBuiltinAudioWavFile('sfx-shutter');
    expect(file.name).toContain('.wav');
    expect(file.type).toBe('audio/wav');
    expect(file.size).toBeGreaterThan(1000);
  });
});
