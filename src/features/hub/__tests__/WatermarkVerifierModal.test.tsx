// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encodeAudioBufferToWav } from '../../audio/engine/wavEncoder';
import {
  createWatermarkPayload,
  embedAudioSpreadWatermark,
  embedWavWatermarkBuffer,
} from '../../../platform/watermark';
import { WatermarkVerifierModal } from '../components/WatermarkVerifierModal';

afterEach(() => {
  cleanup();
});

function createDualWatermarkedWavFile(hexId: string): File {
  const sampleRate = 44100;
  const length = Math.floor(sampleRate * 2.5);
  const left = new Float32Array(length);
  for (let n = 0; n < length; n += 1) {
    const t = n / sampleRate;
    left[n] = 0.28 * Math.sin(2 * Math.PI * 330 * t) + 0.14 * Math.sin(2 * Math.PI * 660 * t);
  }
  const payload = createWatermarkPayload('audio', hexId, Date.UTC(2026, 11, 13, 12, 0, 0));
  embedAudioSpreadWatermark([left], sampleRate, payload);

  const rawWav = encodeAudioBufferToWav({
    numberOfChannels: 1,
    sampleRate,
    length,
    duration: length / sampleRate,
    getChannelData: () => left,
  });
  const taggedWav = embedWavWatermarkBuffer(rawWav, payload);
  return new File([taggedWav], `mix-${hexId}.wav`, { type: 'audio/wav' });
}

describe('WatermarkVerifierModal UI (jsdom integration)', () => {
  it('verifies a dual-layer watermarked WAV file and renders workspace, hex ID, and both layer badges', async () => {
    const onClose = vi.fn();
    const { container } = render(<WatermarkVerifierModal isOpen onClose={onClose} />);

    expect(screen.getByText('隱形浮水印查驗器')).toBeTruthy();

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    const file = createDualWatermarkedWavFile('a9c4');
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('已驗證 · CA Studio 雙層隱形浮水印')).toBeTruthy();
    });

    expect(screen.getByText('音樂剪輯')).toBeTruthy();
    expect(screen.getByText('#a9c4')).toBeTruthy();
    expect(screen.getByText(/第一層 · 聲學中頻擴頻浮水印/)).toBeTruthy();
    expect(screen.getByText(/第二層 · WAV RIFF INFO 簽章區塊/)).toBeTruthy();
  });

  it('reports not-found cleanly for unwatermarked files and closes on Escape', async () => {
    const onClose = vi.fn();
    const { container } = render(<WatermarkVerifierModal isOpen onClose={onClose} />);

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const unwatermarked = new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], 'plain.bin', {
      type: 'application/octet-stream',
    });
    fireEvent.change(fileInput, { target: { files: [unwatermarked] } });

    await waitFor(() => {
      expect(screen.getByText('未偵測到 CA Studio 隱形浮水印')).toBeTruthy();
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
