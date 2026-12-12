import { Mp3Encoder } from '@breezystack/lamejs';
import type { Mp3WorkerRequest, Mp3WorkerResponse } from '../types/audio.types';

const MPEG_FRAME_SAMPLES = 1152;

interface DedicatedWorkerScopeLike {
  onmessage: ((event: MessageEvent<Mp3WorkerRequest>) => void) | null;
  postMessage(message: Mp3WorkerResponse, transfer?: Transferable[]): void;
}

const workerScope = self as unknown as DedicatedWorkerScopeLike;

function concatUint8Chunks(chunks: readonly Uint8Array[]): Uint8Array {
  let totalBytes = 0;
  for (const chunk of chunks) {
    totalBytes += chunk.byteLength;
  }
  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

workerScope.onmessage = (event: MessageEvent<Mp3WorkerRequest>) => {
  const req = event.data;
  if (!req || req.type !== 'ENCODE') return;

  const { jobId, channels, sampleRate, bitrateKbps, leftPcm, rightPcm } = req;

  try {
    const encoder = new Mp3Encoder(channels, sampleRate, bitrateKbps);
    const totalSamples = leftPcm.length;
    const chunks: Uint8Array[] = [];

    let lastReportedPercent = -1;
    const reportProgress = (percent: number) => {
      const clamped = Math.max(0, Math.min(99, Math.round(percent)));
      if (clamped !== lastReportedPercent) {
        lastReportedPercent = clamped;
        workerScope.postMessage({ type: 'PROGRESS', jobId, percent: clamped });
      }
    };

    reportProgress(0);

    for (let offset = 0; offset < totalSamples; offset += MPEG_FRAME_SAMPLES) {
      const end = Math.min(totalSamples, offset + MPEG_FRAME_SAMPLES);
      const leftSlice = leftPcm.subarray(offset, end);
      const encoded =
        channels === 2 && rightPcm
          ? encoder.encodeBuffer(leftSlice, rightPcm.subarray(offset, end))
          : encoder.encodeBuffer(leftSlice);

      if (encoded.length > 0) {
        chunks.push(new Uint8Array(encoded));
      }

      const rawPercent = totalSamples > 0 ? Math.floor((end / totalSamples) * 98) : 98;
      if (rawPercent - lastReportedPercent >= 4 || end >= totalSamples) {
        reportProgress(rawPercent);
      }
    }

    const flushed = encoder.flush();
    if (flushed.length > 0) {
      chunks.push(new Uint8Array(flushed));
    }

    const merged = concatUint8Chunks(chunks);
    const mp3Buffer = merged.buffer as ArrayBuffer;

    workerScope.postMessage({ type: 'PROGRESS', jobId, percent: 100 });
    workerScope.postMessage({ type: 'DONE', jobId, mp3Buffer }, [mp3Buffer]);
  } catch (err) {
    const message =
      err instanceof Error && err.message ? err.message : 'MP3 背景編碼器發生未知錯誤。';
    workerScope.postMessage({ type: 'ERROR', jobId, message });
  }
};
