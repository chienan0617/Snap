import { formatExportFileNameWithHex } from '../../../platform/exportFileName';
import {
  cloneAndWatermarkAudioChannels,
  createWatermarkPayload,
  embedMp3WatermarkBlob,
  embedWavWatermarkBuffer,
} from '../../../platform/watermark';
import { MAX_AUDIO_DURATION_MS } from '../constants/audioConfig';
import type {
  AudioError,
  AudioErrorCode,
  AudioExportFormat,
  AudioExportOptions,
  AudioExportResult,
  AudioProjectPayload,
  Mp3WorkerRequest,
  Mp3WorkerResponse,
  Result,
} from '../types/audio.types';
import { computeAudioProjectDurationMs } from './audioTimelineMath';
import { scheduleTrackPlaybackGraph } from './trackDspGraph';
import { encodeAudioBufferToWav } from './wavEncoder';

export interface SharedBgmSaveAdapter {
  save(
    title: string,
    durationMs: number,
    blob: Blob,
  ): Promise<Result<{ id: string }, AudioError>>;
}

export interface AudioExportEngineDeps {
  sharedBgmSaver?: SharedBgmSaveAdapter;
}

function makeError(
  code: AudioErrorCode,
  message: string,
  recoverable = true,
): Result<never, AudioError> {
  return { ok: false, error: { code, message, recoverable } };
}

function sanitizeBaseFileName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\.[^/.]+$/, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .slice(0, 48);
  return cleaned || 'ca-studio-audio';
}

export function buildAudioExportFileName(raw: string, format: AudioExportFormat): string {
  return formatExportFileNameWithHex(sanitizeBaseFileName(raw), format);
}

function float32ToInt16(channel: Float32Array): Int16Array {
  const out = new Int16Array(channel.length);
  for (let i = 0; i < channel.length; i += 1) {
    const raw = channel[i];
    const clamped = Number.isFinite(raw) ? Math.max(-1, Math.min(1, raw)) : 0;
    out[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }
  return out;
}

/**
 * Offline multi-track mixdown and dual-format export coordinator:
 *  - Mixes tracks using OfflineAudioContext + shared `scheduleTrackPlaybackGraph()` (ADR-001)
 *  - Encodes lossless 16-bit WAV directly via pure TypeScript `encodeAudioBufferToWav()`
 *  - Encodes MP3 (128/192/320 kbps) off the main thread in `mp3Encoder.worker.ts` using Transferables
 *  - Optionally persists finished audio to the cross-workspace Shared BGM Repository
 */
export class AudioExportEngine {
  private readonly sharedBgmSaver?: SharedBgmSaveAdapter;

  constructor(deps: AudioExportEngineDeps = {}) {
    this.sharedBgmSaver = deps.sharedBgmSaver;
  }

  private encodeMp3InWorker(
    channelsData: readonly Float32Array[],
    sampleRate: number,
    options: AudioExportOptions,
  ): Promise<Result<Blob, AudioError>> {
    return new Promise((resolve) => {
      if (options.signal.aborted) {
        resolve(makeError('EXPORT_ABORTED', '已取消音訊匯出。', true));
        return;
      }

      if (typeof Worker === 'undefined') {
        resolve(
          makeError(
            'ENCODER_WORKER_FAILED',
            '目前瀏覽器不支援背景 Web Worker，請改以無損 WAV 匯出。',
            true,
          ),
        );
        return;
      }

      const channels: 1 | 2 = channelsData.length >= 2 ? 2 : 1;
      const leftPcm = float32ToInt16(channelsData[0]);
      const rightPcm = channels === 2 ? float32ToInt16(channelsData[1]) : null;

      let worker: Worker;
      try {
        worker = new Worker(new URL('../workers/mp3Encoder.worker.ts', import.meta.url), {
          type: 'module',
        });
      } catch {
        resolve(
          makeError(
            'ENCODER_WORKER_FAILED',
            '無法啟動 MP3 背景編碼器，請改用無損 WAV 或重新整理後再試。',
            true,
          ),
        );
        return;
      }

      let settled = false;
      const cleanupAndResolve = (res: Result<Blob, AudioError>) => {
        if (settled) return;
        settled = true;
        options.signal.removeEventListener('abort', handleAbort);
        worker.onmessage = null;
        worker.onerror = null;
        worker.terminate();
        resolve(res);
      };

      const handleAbort = () => {
        cleanupAndResolve(makeError('EXPORT_ABORTED', '已取消 MP3 匯出。', true));
      };

      options.signal.addEventListener('abort', handleAbort, { once: true });

      const jobId = `mp3_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

      worker.onmessage = (event: MessageEvent<Mp3WorkerResponse>) => {
        const msg = event.data;
        if (!msg || msg.jobId !== jobId) return;

        if (msg.type === 'PROGRESS') {
          const mapped = 35 + Math.round(msg.percent * 0.55); // 35% -> 90%
          options.onProgress(Math.min(90, mapped), 'encoding');
          return;
        }

        if (msg.type === 'DONE') {
          const blob = new Blob([msg.mp3Buffer], { type: 'audio/mpeg' });
          cleanupAndResolve({ ok: true, value: blob });
          return;
        }

        if (msg.type === 'ERROR') {
          cleanupAndResolve(
            makeError('ENCODER_WORKER_FAILED', msg.message || 'MP3 編碼失敗。', true),
          );
        }
      };

      worker.onerror = (err) => {
        cleanupAndResolve(
          makeError(
            'ENCODER_WORKER_FAILED',
            err.message || 'MP3 背景編碼執行緒發生異常。',
            true,
          ),
        );
      };

      const request: Mp3WorkerRequest = {
        type: 'ENCODE',
        jobId,
        channels,
        sampleRate,
        bitrateKbps: options.mp3BitrateKbps,
        leftPcm,
        rightPcm,
      };

      const transferables: Transferable[] = [leftPcm.buffer];
      if (rightPcm) transferables.push(rightPcm.buffer);
      worker.postMessage(request, transferables);
    });
  }

  async exportMixdown(
    payload: AudioProjectPayload,
    bufferLookup: (assetId: string) => AudioBuffer | null,
    options: AudioExportOptions,
  ): Promise<Result<AudioExportResult, AudioError>> {
    if (options.signal.aborted) {
      return makeError('EXPORT_ABORTED', '已取消音訊匯出。', true);
    }

    const totalDurationMs = computeAudioProjectDurationMs(payload.clips);
    if (payload.clips.length === 0 || totalDurationMs <= 0) {
      return makeError('INVALID_OPERATION', '時間軸內尚無可匯出的音訊片段。', true);
    }

    if (totalDurationMs > MAX_AUDIO_DURATION_MS) {
      return makeError('DURATION_EXCEEDED', '音訊總長超過 30 分鐘上限，無法匯出。', true);
    }

    if (typeof OfflineAudioContext === 'undefined') {
      return makeError('AUDIO_DECODE_FAILED', '目前瀏覽器不支援 OfflineAudioContext 離線混音。', false);
    }

    options.onProgress(5, 'mixing');

    const sampleRate = options.sampleRate || 44100;
    const totalFrames = Math.max(1, Math.ceil((totalDurationMs / 1000) * sampleRate));

    let renderedBuffer: AudioBuffer;
    try {
      const offlineCtx = new OfflineAudioContext(2, totalFrames, sampleRate);
      scheduleTrackPlaybackGraph(
        offlineCtx,
        offlineCtx.destination,
        payload.tracks,
        payload.clips,
        bufferLookup,
        0,
        payload.masterVolume,
      );

      options.onProgress(15, 'mixing');
      renderedBuffer = await offlineCtx.startRendering();
    } catch {
      return makeError('AUDIO_DECODE_FAILED', '離線音訊混音失敗，請確認素材完整後再試。', true);
    }

    if (options.signal.aborted) {
      return makeError('EXPORT_ABORTED', '已取消音訊匯出。', true);
    }

    options.onProgress(35, 'encoding');

    const baseName = sanitizeBaseFileName(options.fileName);
    const watermark = createWatermarkPayload('audio');
    const { channels: watermarkedChannels } = cloneAndWatermarkAudioChannels(
      renderedBuffer,
      watermark,
    );
    const watermarkedBufferLike = {
      numberOfChannels: watermarkedChannels.length,
      sampleRate: renderedBuffer.sampleRate,
      length: renderedBuffer.length,
      duration: renderedBuffer.duration,
      getChannelData: (ch: number) => watermarkedChannels[ch] ?? watermarkedChannels[0],
    };

    let outputBlob: Blob;
    let outputFileName: string;
    let mimeType: 'audio/wav' | 'audio/mpeg';

    if (options.format === 'wav') {
      const rawWavBuffer = encodeAudioBufferToWav(watermarkedBufferLike);
      const taggedWavBuffer = embedWavWatermarkBuffer(rawWavBuffer, watermark);
      outputBlob = new Blob([taggedWavBuffer], { type: 'audio/wav' });
      outputFileName = formatExportFileNameWithHex(baseName, 'wav', watermark.hexId);
      mimeType = 'audio/wav';
      options.onProgress(90, 'encoding');
    } else {
      const mp3Res = await this.encodeMp3InWorker(
        watermarkedChannels,
        renderedBuffer.sampleRate,
        options,
      );
      if (!mp3Res.ok) {
        return mp3Res;
      }
      outputBlob = await embedMp3WatermarkBlob(mp3Res.value, watermark);
      outputFileName = formatExportFileNameWithHex(baseName, 'mp3', watermark.hexId);
      mimeType = 'audio/mpeg';
    }

    if (options.signal.aborted) {
      return makeError('EXPORT_ABORTED', '已取消音訊匯出。', true);
    }

    let sharedBgmId: string | undefined;
    if (options.saveToVideoBgmLibrary && this.sharedBgmSaver) {
      options.onProgress(94, 'saving');
      const saveRes = await this.sharedBgmSaver.save(baseName, totalDurationMs, outputBlob);
      if (!saveRes.ok) {
        return saveRes;
      }
      sharedBgmId = saveRes.value.id;
    }

    options.onProgress(100, 'saving');

    return {
      ok: true,
      value: {
        blob: outputBlob,
        fileName: outputFileName,
        mimeType,
        durationMs: totalDurationMs,
        sharedBgmId,
      },
    };
  }
}
