import {
  ArrayBufferTarget,
  FileSystemWritableFileStreamTarget,
  Muxer,
} from 'mp4-muxer';
import { formatExportFileNameWithHex } from '../../../platform/exportFileName';
import {
  buildMp4WatermarkFreeBox,
  createWatermarkPayload,
  embedAudioSpreadWatermark,
  embedCanvasDctWatermark,
  embedMp4WatermarkBlob,
  embedWebmWatermarkBlob,
  type WatermarkPayload,
} from '../../../platform/watermark';
import {
  DEFAULT_AUDIO_BITRATE_BPS,
  DEFAULT_VIDEO_BITRATE_BPS,
  getExportDimensions,
  MAX_ENCODE_QUEUE_SIZE,
  MAX_PROJECT_DURATION_MS,
} from '../constants/videoConfig';
import type {
  ExportBackend,
  Result,
  VideoError,
  VideoExportOptions,
  VideoExportResult,
  VideoProjectPayload,
} from '../types/video.types';
import { mediaStorage, type MediaStorageService } from './mediaStorage';
import { hasActiveSpeedCurve, sampleSpeedCurveOverTimeline } from './speedCurveMath';
import {
  clampFadeMs,
  clampSpeed,
  clampVolume,
  computeTotalDurationMs,
  getClipEffectiveDurationMs,
  validateTimelineDuration,
} from './timelineMath';
import { VideoPlaybackEngine } from './videoPlaybackEngine';

const AUDIO_SAMPLE_RATE = 48_000;
const AUDIO_CHANNELS = 2;
const AAC_FRAME_SAMPLES = 1024;
const H264_CODEC_CANDIDATES = ['avc1.4d002a', 'avc1.640028', 'avc1.42001f'] as const;

function makeError(
  code: VideoError['code'],
  message: string,
  recoverable = true,
): Result<never, VideoError> {
  return { ok: false, error: { code, message, recoverable } };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function buildExportFileName(extension: 'mp4' | 'webm', hexId?: string): string {
  const now = new Date();
  const stamp = now.toISOString().slice(0, 10).replace(/-/g, '');
  const time = now.toTimeString().slice(0, 8).replace(/:/g, '');
  return formatExportFileNameWithHex(`ca-studio-video-${stamp}-${time}`, extension, hexId);
}

function applyAudioWatermarkInPlace(audioBuffer: AudioBuffer, payload: WatermarkPayload): void {
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < audioBuffer.numberOfChannels; ch += 1) {
    channels.push(audioBuffer.getChannelData(ch));
  }
  embedAudioSpreadWatermark(channels, audioBuffer.sampleRate, payload);
}

async function resolveSupportedH264Config(
  width: number,
  height: number,
  fps: number,
  bitrate: number,
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoEncoder.isConfigSupported !== 'function') {
    return null;
  }
  for (const codec of H264_CODEC_CANDIDATES) {
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate,
      framerate: fps,
      avc: { format: 'avc' },
    };
    try {
      const support = await VideoEncoder.isConfigSupported(config);
      if (support.supported) {
        return config;
      }
    } catch {
      // Try next H.264 profile
    }
  }
  return null;
}

async function resolveSupportedAacConfig(bitrate: number): Promise<AudioEncoderConfig | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioEncoder.isConfigSupported !== 'function') {
    return null;
  }
  const config: AudioEncoderConfig = {
    codec: 'mp4a.40.2',
    numberOfChannels: AUDIO_CHANNELS,
    sampleRate: AUDIO_SAMPLE_RATE,
    bitrate,
  };
  try {
    const support = await AudioEncoder.isConfigSupported(config);
    return support.supported ? config : null;
  } catch {
    return null;
  }
}

function pickMediaRecorderMimeType(): { mimeType: string; container: 'video/mp4' | 'video/webm'; ext: 'mp4' | 'webm' } {
  if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
    const candidates: Array<{ mime: string; container: 'video/mp4' | 'video/webm'; ext: 'mp4' | 'webm' }> = [
      { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', container: 'video/mp4', ext: 'mp4' },
      { mime: 'video/mp4', container: 'video/mp4', ext: 'mp4' },
      { mime: 'video/webm;codecs=vp9,opus', container: 'video/webm', ext: 'webm' },
      { mime: 'video/webm;codecs=vp8,opus', container: 'video/webm', ext: 'webm' },
      { mime: 'video/webm', container: 'video/webm', ext: 'webm' },
    ];
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported(c.mime)) {
        return { mimeType: c.mime, container: c.container, ext: c.ext };
      }
    }
  }
  return { mimeType: '', container: 'video/webm', ext: 'webm' };
}

export interface VideoExportEngineDeps {
  storage?: MediaStorageService;
  createPlaybackEngine?: () => VideoPlaybackEngine;
  isWebCodecsAvailable?: () => boolean;
}

export class VideoExportEngine {
  private readonly storage: MediaStorageService;
  private readonly createPlaybackEngine: () => VideoPlaybackEngine;
  private readonly checkWebCodecs: () => boolean;

  constructor(deps: VideoExportEngineDeps = {}) {
    this.storage = deps.storage ?? mediaStorage;
    this.createPlaybackEngine =
      deps.createPlaybackEngine ?? (() => new VideoPlaybackEngine(this.storage));
    this.checkWebCodecs = deps.isWebCodecsAvailable ?? VideoExportEngine.isWebCodecsSupported;
  }

  static isWebCodecsSupported(): boolean {
    return (
      typeof VideoEncoder !== 'undefined' &&
      typeof VideoFrame !== 'undefined' &&
      typeof EncodedVideoChunk !== 'undefined'
    );
  }

  static isStreamSavePickerSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function'
    );
  }

  /**
   * Determines which export backend will be used in the current browser environment.
   */
  resolveBackend(): ExportBackend {
    return this.checkWebCodecs() ? 'webcodecs' : 'mediarecorder';
  }

  /**
   * Mixes all unmuted VideoClip original audio + BGM AudioTrackClips into a single stereo 48kHz AudioBuffer.
   */
  private async mixProjectAudio(
    projectId: string,
    payload: VideoProjectPayload,
    totalDurationMs: number,
    signal: AbortSignal,
  ): Promise<AudioBuffer | null> {
    if (typeof OfflineAudioContext === 'undefined') return null;

    const activeVideoClips = payload.clips.filter((c) => !c.muted && clampVolume(c.volume) > 0);
    const activeAudioClips = payload.audioClips.filter(
      (a) => a.sourceType === 'local' && !a.muted && clampVolume(a.volume) > 0,
    );
    const activePipVideoClips = payload.pipTracks.filter(
      (p) => p.mediaKind === 'video' && !p.muted && clampVolume(p.volume) > 0,
    );
    if (
      activeVideoClips.length === 0 &&
      activeAudioClips.length === 0 &&
      activePipVideoClips.length === 0
    ) {
      return null;
    }

    const totalFrames = Math.max(1, Math.ceil((totalDurationMs / 1000) * AUDIO_SAMPLE_RATE));
    const offlineCtx = new OfflineAudioContext(AUDIO_CHANNELS, totalFrames, AUDIO_SAMPLE_RATE);
    const decodedCache = new Map<string, AudioBuffer | null>();

    const decodeAsset = async (assetId: string): Promise<AudioBuffer | null> => {
      if (decodedCache.has(assetId)) return decodedCache.get(assetId) ?? null;
      const fileRes = await this.storage.readMediaFile(projectId, assetId);
      if (!fileRes.ok) {
        decodedCache.set(assetId, null);
        return null;
      }
      try {
        const arrayBuf = await fileRes.value.arrayBuffer();
        const decoded = await offlineCtx.decodeAudioData(arrayBuf.slice(0));
        decodedCache.set(assetId, decoded);
        return decoded;
      } catch {
        // Video file may have no audio track — treat as silent rather than failing export
        decodedCache.set(assetId, null);
        return null;
      }
    };

    let scheduledCount = 0;

    for (const clip of activeVideoClips) {
      if (signal.aborted) return null;
      const buffer = await decodeAsset(clip.mediaAssetId);
      if (!buffer) continue;

      const source = offlineCtx.createBufferSource();
      source.buffer = buffer;

      const gain = offlineCtx.createGain();
      const baseGain = clampVolume(clip.volume);
      gain.gain.value = baseGain;

      source.connect(gain);
      gain.connect(offlineCtx.destination);

      const whenSec = Math.max(0, clip.timelineStartMs / 1000);
      const offsetSec = Math.max(0, clip.trimStartMs / 1000);
      const sourceSpanSec = Math.max(0.01, (clip.trimEndMs - clip.trimStartMs) / 1000);
      const effDurSec = Math.max(0.02, getClipEffectiveDurationMs(clip) / 1000);

      if (offsetSec < buffer.duration) {
        const fadeInSec = Math.min(effDurSec * 0.5, clampFadeMs(clip.fadeInMs) / 1000);
        const fadeOutSec = Math.min(effDurSec * 0.5, clampFadeMs(clip.fadeOutMs) / 1000);
        if (fadeInSec > 0 || fadeOutSec > 0) {
          gain.gain.setValueAtTime(fadeInSec > 0 ? 0 : baseGain, whenSec);
          if (fadeInSec > 0) {
            gain.gain.linearRampToValueAtTime(baseGain, whenSec + fadeInSec);
          }
          if (fadeOutSec > 0) {
            gain.gain.setValueAtTime(baseGain, Math.max(whenSec + fadeInSec, whenSec + effDurSec - fadeOutSec));
            gain.gain.linearRampToValueAtTime(0, whenSec + effDurSec);
          }
        }

        if (hasActiveSpeedCurve(clip)) {
          const rateCurve = sampleSpeedCurveOverTimeline(clip, 128);
          try {
            source.playbackRate.setValueCurveAtTime(rateCurve, whenSec, effDurSec);
          } catch {
            source.playbackRate.value = clampSpeed(clip.speed);
          }
          source.start(whenSec, offsetSec);
          source.stop(whenSec + effDurSec);
        } else {
          const speed = clampSpeed(clip.speed);
          source.playbackRate.value = speed;
          source.start(whenSec, offsetSec, Math.min(sourceSpanSec, buffer.duration - offsetSec));
        }
        scheduledCount += 1;
      }
    }

    for (const bgm of activeAudioClips) {
      if (signal.aborted) return null;
      const buffer = await decodeAsset(bgm.mediaAssetId);
      if (!buffer) continue;

      const source = offlineCtx.createBufferSource();
      source.buffer = buffer;
      const gain = offlineCtx.createGain();
      const baseGain = clampVolume(bgm.volume);
      gain.gain.value = baseGain;

      source.connect(gain);
      gain.connect(offlineCtx.destination);

      const whenSec = Math.max(0, bgm.timelineStartMs / 1000);
      const offsetSec = Math.max(0, bgm.trimStartMs / 1000);
      const remainingProjectSec = Math.max(0, totalDurationMs / 1000 - whenSec);
      const clipDurSec = Math.min(
        remainingProjectSec,
        Math.max(0.01, (bgm.trimEndMs - bgm.trimStartMs) / 1000),
      );

      if (offsetSec < buffer.duration && clipDurSec > 0) {
        const playDurSec = Math.min(clipDurSec, buffer.duration - offsetSec);
        const fadeInSec = Math.min(playDurSec * 0.5, clampFadeMs(bgm.fadeInMs) / 1000);
        const fadeOutSec = Math.min(playDurSec * 0.5, clampFadeMs(bgm.fadeOutMs) / 1000);
        if (fadeInSec > 0 || fadeOutSec > 0) {
          gain.gain.setValueAtTime(fadeInSec > 0 ? 0 : baseGain, whenSec);
          if (fadeInSec > 0) {
            gain.gain.linearRampToValueAtTime(baseGain, whenSec + fadeInSec);
          }
          if (fadeOutSec > 0) {
            gain.gain.setValueAtTime(baseGain, Math.max(whenSec + fadeInSec, whenSec + playDurSec - fadeOutSec));
            gain.gain.linearRampToValueAtTime(0, whenSec + playDurSec);
          }
        }
        source.start(whenSec, offsetSec, playDurSec);
        scheduledCount += 1;
      }
    }

    for (const pip of activePipVideoClips) {
      if (signal.aborted) return null;
      const buffer = await decodeAsset(pip.mediaAssetId);
      if (!buffer) continue;

      const source = offlineCtx.createBufferSource();
      source.buffer = buffer;
      const gain = offlineCtx.createGain();
      gain.gain.value = clampVolume(pip.volume);

      source.connect(gain);
      gain.connect(offlineCtx.destination);

      const whenSec = Math.max(0, pip.startMs / 1000);
      const offsetSec = Math.max(0, pip.trimStartMs / 1000);
      const remainingProjectSec = Math.max(0, totalDurationMs / 1000 - whenSec);
      const spanSec = Math.min(
        remainingProjectSec,
        Math.max(0.01, (pip.endMs - pip.startMs) / 1000),
      );
      if (offsetSec < buffer.duration && spanSec > 0) {
        source.start(whenSec, offsetSec, Math.min(spanSec, buffer.duration - offsetSec));
        scheduledCount += 1;
      }
    }

    if (scheduledCount === 0 || signal.aborted) return null;
    return offlineCtx.startRendering();
  }

  /**
   * Encodes a mixed stereo AudioBuffer into AAC via WebCodecs AudioEncoder with strict AudioData.close().
   */
  private async encodeMixedAudioTrack(
    audioBuffer: AudioBuffer,
    audioEncoder: AudioEncoder,
    signal: AbortSignal,
  ): Promise<void> {
    const channels = Math.min(AUDIO_CHANNELS, audioBuffer.numberOfChannels);
    const leftData = audioBuffer.getChannelData(0);
    const rightData = channels > 1 ? audioBuffer.getChannelData(1) : leftData;
    const totalSamples = audioBuffer.length;

    for (let offset = 0; offset < totalSamples; offset += AAC_FRAME_SAMPLES) {
      if (signal.aborted) break;

      while (audioEncoder.encodeQueueSize > MAX_ENCODE_QUEUE_SIZE) {
        if (signal.aborted) break;
        await sleep(5);
      }
      if (signal.aborted) break;

      const frameCount = Math.min(AAC_FRAME_SAMPLES, totalSamples - offset);
      const planar = new Float32Array(frameCount * AUDIO_CHANNELS);
      planar.set(leftData.subarray(offset, offset + frameCount), 0);
      planar.set(rightData.subarray(offset, offset + frameCount), frameCount);

      const timestampUs = Math.round((offset / AUDIO_SAMPLE_RATE) * 1_000_000);
      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate: AUDIO_SAMPLE_RATE,
        numberOfFrames: frameCount,
        numberOfChannels: AUDIO_CHANNELS,
        timestamp: timestampUs,
        data: planar,
      });

      try {
        audioEncoder.encode(audioData);
      } finally {
        audioData.close();
      }
    }
  }

  private async exportViaWebCodecs(
    projectId: string,
    exportPayload: VideoProjectPayload,
    totalDurationMs: number,
    width: number,
    height: number,
    options: VideoExportOptions,
    startedAt: number,
    invisibleWatermark: WatermarkPayload,
  ): Promise<Result<VideoExportResult, VideoError>> {
    const videoBitrate =
      options.videoBitrateBps ?? DEFAULT_VIDEO_BITRATE_BPS[options.resolution];
    const audioBitrate = options.audioBitrateBps ?? DEFAULT_AUDIO_BITRATE_BPS;

    const videoConfig = await resolveSupportedH264Config(width, height, options.fps, videoBitrate);
    if (!videoConfig) {
      return makeError(
        'WEBCODECS_UNAVAILABLE',
        '目前環境不支援 H.264 硬體編碼，自動切換相容匯出模式。',
        true,
      );
    }

    if (options.signal.aborted) {
      return makeError('EXPORT_ABORTED', '已取消匯出。', true);
    }

    // Stage 1: Mix Audio (0% -> 12%)
    options.onProgress(2, 'audio');
    const mixedAudio = await this.mixProjectAudio(
      projectId,
      exportPayload,
      totalDurationMs,
      options.signal,
    );
    if (options.signal.aborted) {
      return makeError('EXPORT_ABORTED', '已取消匯出。', true);
    }

    const aacConfig = mixedAudio ? await resolveSupportedAacConfig(audioBitrate) : null;
    const includeAudio = Boolean(mixedAudio && aacConfig);
    options.onProgress(12, 'audio');

    const useStreamTarget = Boolean(options.writableStream);
    const streamTarget = options.writableStream
      ? new FileSystemWritableFileStreamTarget(options.writableStream)
      : null;
    const bufferTarget = streamTarget ? null : new ArrayBufferTarget();

    const muxer = new Muxer<ArrayBufferTarget | FileSystemWritableFileStreamTarget>({
      target: streamTarget ?? (bufferTarget as ArrayBufferTarget),
      video: {
        codec: 'avc',
        width,
        height,
        frameRate: options.fps,
      },
      ...(includeAudio
        ? {
            audio: {
              codec: 'aac',
              numberOfChannels: AUDIO_CHANNELS,
              sampleRate: AUDIO_SAMPLE_RATE,
            },
          }
        : {}),
      fastStart: useStreamTarget ? false : 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    let encoderError: Error | null = null;
    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => {
        muxer.addVideoChunk(chunk, meta);
      },
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });

    let audioEncoder: AudioEncoder | null = null;
    if (includeAudio && aacConfig) {
      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => {
          muxer.addAudioChunk(chunk, meta);
        },
        error: (err) => {
          encoderError = err instanceof Error ? err : new Error(String(err));
        },
      });
    }

    const playbackEngine = this.createPlaybackEngine();
    const offscreenCanvas = document.createElement('canvas');
    offscreenCanvas.width = width;
    offscreenCanvas.height = height;

    try {
      videoEncoder.configure(videoConfig);
      if (audioEncoder && aacConfig) {
        audioEncoder.configure(aacConfig);
      }

      playbackEngine.mount(offscreenCanvas);
      await playbackEngine.syncProject(projectId, exportPayload);

      // Encode mixed audio track first (fast non-real-time) with Layer 1 audio watermark
      if (audioEncoder && mixedAudio) {
        applyAudioWatermarkInPlace(mixedAudio, invisibleWatermark);
        await this.encodeMixedAudioTrack(mixedAudio, audioEncoder, options.signal);
        if (options.signal.aborted) {
          return makeError('EXPORT_ABORTED', '已取消匯出。', true);
        }
        await audioEncoder.flush();
      }

      // Stage 2: Deterministic Video Frame Encoding Loop with Backpressure (12% -> 94%)
      const frameDurationMs = 1000 / options.fps;
      const frameDurationUs = Math.round(1_000_000 / options.fps);
      const totalFrames = Math.max(1, Math.ceil((totalDurationMs / 1000) * options.fps));
      const keyFrameInterval = options.fps * 2;

      for (let frameIdx = 0; frameIdx < totalFrames; frameIdx += 1) {
        if (options.signal.aborted) {
          return makeError('EXPORT_ABORTED', '已取消匯出。', true);
        }
        if (encoderError) {
          throw encoderError;
        }

        // Strict Backpressure Guard: encodeQueueSize <= 5
        while (videoEncoder.encodeQueueSize > MAX_ENCODE_QUEUE_SIZE) {
          if (options.signal.aborted) {
            return makeError('EXPORT_ABORTED', '已取消匯出。', true);
          }
          if (encoderError) throw encoderError;
          await sleep(8);
        }

        const timeMs = Math.min(totalDurationMs, Math.round(frameIdx * frameDurationMs));
        await playbackEngine.seekAndCompositeOffscreen(offscreenCanvas, timeMs, exportPayload);

        if (options.signal.aborted) {
          return makeError('EXPORT_ABORTED', '已取消匯出。', true);
        }

        // Layer 1: Embed imperceptible DCT watermark on opening frames, every keyframe, and closing frame
        if (
          frameIdx <= 2 ||
          frameIdx % keyFrameInterval === 0 ||
          frameIdx === totalFrames - 1
        ) {
          embedCanvasDctWatermark(offscreenCanvas, invisibleWatermark);
        }

        const timestampUs = frameIdx * frameDurationUs;
        const videoFrame = new VideoFrame(offscreenCanvas, {
          timestamp: timestampUs,
          duration: frameDurationUs,
        });

        try {
          videoEncoder.encode(videoFrame, {
            keyFrame: frameIdx % keyFrameInterval === 0,
          });
        } finally {
          videoFrame.close();
        }

        if (frameIdx % 4 === 0 || frameIdx === totalFrames - 1) {
          const videoPct = 12 + Math.round(((frameIdx + 1) / totalFrames) * 82);
          options.onProgress(Math.min(94, videoPct), 'video');
        }
      }

      // Stage 3: Finalize Muxer (94% -> 100%)
      options.onProgress(96, 'muxing');
      await videoEncoder.flush();
      if (encoderError) throw encoderError;

      muxer.finalize();
      if (options.writableStream) {
        // Layer 2: Append spec-compliant ISO BMFF free box carrying signed watermark tag
        const freeBox = buildMp4WatermarkFreeBox(invisibleWatermark);
        const copy = new Uint8Array(freeBox.byteLength);
        copy.set(freeBox);
        await options.writableStream.write(copy.buffer);
        await options.writableStream.close();
      }
      options.onProgress(100, 'muxing');

      const blob = bufferTarget
        ? await embedMp4WatermarkBlob(
            new Blob([bufferTarget.buffer], { type: 'video/mp4' }),
            invisibleWatermark,
          )
        : null;

      return {
        ok: true,
        value: {
          blob,
          mimeType: 'video/mp4',
          fileName: buildExportFileName('mp4', invisibleWatermark.hexId),
          backendUsed: 'webcodecs',
          elapsedMs: Math.max(1, Math.round(performance.now() - startedAt)),
        },
      };
    } catch (err) {
      if (options.writableStream) {
        await options.writableStream.abort().catch(() => undefined);
      }
      if (options.signal.aborted) {
        return makeError('EXPORT_ABORTED', '已取消匯出。', true);
      }
      const msg = err instanceof Error ? err.message : String(err);
      return makeError('WEBCODECS_UNAVAILABLE', `硬體編碼失敗：${msg}`, true);
    } finally {
      if (videoEncoder.state !== 'closed') {
        try {
          videoEncoder.close();
        } catch {
          // ignore close errors
        }
      }
      if (audioEncoder && audioEncoder.state !== 'closed') {
        try {
          audioEncoder.close();
        } catch {
          // ignore close errors
        }
      }
      playbackEngine.dispose();
    }
  }

  private async exportViaMediaRecorder(
    projectId: string,
    exportPayload: VideoProjectPayload,
    totalDurationMs: number,
    width: number,
    height: number,
    options: VideoExportOptions,
    startedAt: number,
    invisibleWatermark: WatermarkPayload,
  ): Promise<Result<VideoExportResult, VideoError>> {
    if (typeof MediaRecorder === 'undefined' || typeof document === 'undefined') {
      return makeError(
        'WEBCODECS_UNAVAILABLE',
        '此瀏覽器同時不支援 WebCodecs 與 MediaRecorder 影片匯出。',
        false,
      );
    }

    if (options.signal.aborted) {
      return makeError('EXPORT_ABORTED', '已取消匯出。', true);
    }

    options.onProgress(5, 'audio');
    const mixedAudio = await this.mixProjectAudio(
      projectId,
      exportPayload,
      totalDurationMs,
      options.signal,
    );
    if (options.signal.aborted) {
      return makeError('EXPORT_ABORTED', '已取消匯出。', true);
    }

    const playbackEngine = this.createPlaybackEngine();
    const recordCanvas = document.createElement('canvas');
    recordCanvas.width = width;
    recordCanvas.height = height;

    let liveAudioCtx: AudioContext | null = null;
    let recorder: MediaRecorder | null = null;

    try {
      playbackEngine.mount(recordCanvas);
      await playbackEngine.syncProject(projectId, exportPayload);

      const canvasStream = recordCanvas.captureStream(options.fps);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      let audioSource: AudioBufferSourceNode | null = null;
      if (mixedAudio && typeof AudioContext !== 'undefined') {
        applyAudioWatermarkInPlace(mixedAudio, invisibleWatermark);
        liveAudioCtx = new AudioContext({ sampleRate: AUDIO_SAMPLE_RATE });
        const dest = liveAudioCtx.createMediaStreamDestination();
        audioSource = liveAudioCtx.createBufferSource();
        audioSource.buffer = mixedAudio;
        audioSource.connect(dest);
        tracks.push(...dest.stream.getAudioTracks());
      }

      const combinedStream = new MediaStream(tracks);
      const { mimeType, container, ext } = pickMediaRecorderMimeType();
      const videoBitsPerSecond =
        options.videoBitrateBps ?? DEFAULT_VIDEO_BITRATE_BPS[options.resolution];

      recorder = new MediaRecorder(
        combinedStream,
        mimeType ? { mimeType, videoBitsPerSecond } : { videoBitsPerSecond },
      );

      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const stoppedPromise = new Promise<void>((resolve) => {
        if (!recorder) return resolve();
        recorder.onstop = () => resolve();
      });

      const onAbort = () => {
        if (recorder && recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // ignore
          }
        }
      };
      options.signal.addEventListener('abort', onAbort, { once: true });

      recorder.start(250);
      if (audioSource) {
        audioSource.start(0);
      }

      const frameMs = 1000 / options.fps;
      const startClock = performance.now();
      let recordedFrameCount = 0;
      let lastWatermarkElapsedMs = -2000;

      while (!options.signal.aborted) {
        const elapsed = performance.now() - startClock;
        const clampedMs = Math.min(totalDurationMs, Math.round(elapsed));
        await playbackEngine.seekAndCompositeOffscreen(recordCanvas, clampedMs, exportPayload);

        if (recordedFrameCount < 3 || elapsed - lastWatermarkElapsedMs >= 2000) {
          embedCanvasDctWatermark(recordCanvas, invisibleWatermark);
          lastWatermarkElapsedMs = elapsed;
        }
        recordedFrameCount += 1;

        const pct = 12 + Math.round((clampedMs / Math.max(1, totalDurationMs)) * 84);
        options.onProgress(Math.min(96, pct), 'video');

        if (elapsed >= totalDurationMs) break;
        await sleep(Math.max(8, Math.round(frameMs * 0.6)));
      }

      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      await stoppedPromise;
      options.signal.removeEventListener('abort', onAbort);

      if (options.signal.aborted) {
        return makeError('EXPORT_ABORTED', '已取消匯出。', true);
      }

      options.onProgress(100, 'muxing');
      const rawBlob = new Blob(chunks, { type: container });
      const blob =
        ext === 'mp4'
          ? await embedMp4WatermarkBlob(rawBlob, invisibleWatermark)
          : await embedWebmWatermarkBlob(rawBlob, invisibleWatermark);
      return {
        ok: true,
        value: {
          blob,
          mimeType: container,
          fileName: buildExportFileName(ext, invisibleWatermark.hexId),
          backendUsed: 'mediarecorder',
          elapsedMs: Math.max(1, Math.round(performance.now() - startedAt)),
        },
      };
    } catch (err) {
      if (options.signal.aborted) {
        return makeError('EXPORT_ABORTED', '已取消匯出。', true);
      }
      const msg = err instanceof Error ? err.message : String(err);
      return makeError('MEDIA_DECODE_FAILED', `相容模式匯出失敗：${msg}`, true);
    } finally {
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      if (liveAudioCtx) {
        void liveAudioCtx.close().catch(() => undefined);
      }
      playbackEngine.dispose();
    }
  }

  async exportProject(
    projectId: string,
    payload: VideoProjectPayload,
    options: VideoExportOptions,
  ): Promise<Result<VideoExportResult, VideoError>> {
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

    if (options.signal.aborted) {
      return makeError('EXPORT_ABORTED', '已取消匯出。', true);
    }

    // EC-09: Reject empty timeline
    if (payload.clips.length === 0) {
      return makeError('INVALID_OPERATION', '時間軸目前沒有影片片段，請先匯入影片再匯出。', true);
    }

    // EC-02: Enforce 10-minute (600,000 ms) project guardrail
    const durationRes = validateTimelineDuration(payload.clips, MAX_PROJECT_DURATION_MS);
    if (!durationRes.ok) {
      return durationRes;
    }

    const totalDurationMs = computeTotalDurationMs(payload.clips);
    if (totalDurationMs <= 0) {
      return makeError('INVALID_OPERATION', '影片總長度為 0，無法匯出。', true);
    }

    // EC-08: Always align output resolution to even-pixel table
    const { width, height } = getExportDimensions(options.resolution, payload.aspectRatio);
    const exportPayload: VideoProjectPayload = {
      ...payload,
      watermarkEnabled: options.watermarkEnabled,
    };
    const invisibleWatermark = createWatermarkPayload('video', options.watermarkHexId);

    if (this.checkWebCodecs()) {
      const wcRes = await this.exportViaWebCodecs(
        projectId,
        exportPayload,
        totalDurationMs,
        width,
        height,
        options,
        startedAt,
        invisibleWatermark,
      );
      if (wcRes.ok || wcRes.error.code !== 'WEBCODECS_UNAVAILABLE') {
        return wcRes;
      }
      // Seamless automatic downgrade to MediaRecorder when WebCodecs hardware init fails
    }

    return this.exportViaMediaRecorder(
      projectId,
      exportPayload,
      totalDurationMs,
      width,
      height,
      options,
      startedAt,
      invisibleWatermark,
    );
  }
}

export const videoExportEngine = new VideoExportEngine();
