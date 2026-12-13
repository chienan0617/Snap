import type { AudioProjectPayload, AudioTrack } from '../types/audio.types';
import {
  clampAudioPan,
  clampEqDb,
  clampMasterVolume,
  computeAudioProjectDurationMs,
  computeEffectiveTrackGain,
} from './audioTimelineMath';
import { scheduleTrackPlaybackGraph, type ScheduledGraphHandle } from './trackDspGraph';

export interface MasterVuLevels {
  /** Normalized peak amplitude [0, 1] for left channel */
  left: number;
  /** Normalized peak amplitude [0, 1] for right channel */
  right: number;
  /** Combined mono peak [0, 1] */
  peak: number;
  /** True when peak >= 0.98 (near 0 dBFS clip indicator) */
  clipped: boolean;
}

/**
 * Real-time multi-track Web Audio playback engine with live parameter modulation
 * (Mute/Solo/Volume/Pan/3-Band EQ without restarting playback) and stereo Master VU metering.
 */
export class AudioPlaybackEngine {
  private audioCtx: AudioContext | null = null;
  private splitter: ChannelSplitterNode | null = null;
  private leftAnalyser: AnalyserNode | null = null;
  private rightAnalyser: AnalyserNode | null = null;
  private leftSamples: Float32Array<ArrayBuffer> | null = null;
  private rightSamples: Float32Array<ArrayBuffer> | null = null;

  private activeGraph: ScheduledGraphHandle | null = null;
  private playing = false;
  private startOffsetMs = 0;
  private anchorCtxTime = 0;
  private totalDurationMs = 0;
  private endTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  private ensureAudioContext(): AudioContext | null {
    if (this.disposed || typeof window === 'undefined') return null;
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.audioCtx = new Ctor();
      this.splitter = this.audioCtx.createChannelSplitter(2);
      this.leftAnalyser = this.audioCtx.createAnalyser();
      this.rightAnalyser = this.audioCtx.createAnalyser();
      this.leftAnalyser.fftSize = 256;
      this.rightAnalyser.fftSize = 256;
      this.leftAnalyser.smoothingTimeConstant = 0.65;
      this.rightAnalyser.smoothingTimeConstant = 0.65;
      this.splitter.connect(this.leftAnalyser, 0);
      this.splitter.connect(this.rightAnalyser, 1);
      this.leftSamples = new Float32Array(new ArrayBuffer(this.leftAnalyser.fftSize * 4));
      this.rightSamples = new Float32Array(new ArrayBuffer(this.rightAnalyser.fftSize * 4));
    }
    return this.audioCtx;
  }

  private clearEndTimer(): void {
    if (this.endTimer !== null) {
      clearTimeout(this.endTimer);
      this.endTimer = null;
    }
  }

  private tearDownActiveGraph(): void {
    this.clearEndTimer();
    if (this.activeGraph) {
      this.activeGraph.stopAll();
      this.activeGraph = null;
    }
  }

  async play(
    payload: AudioProjectPayload,
    bufferLookup: (assetId: string) => AudioBuffer | null,
    fromTimeMs: number,
    onEnded?: () => void,
  ): Promise<boolean> {
    if (this.disposed) return false;
    const totalMs = computeAudioProjectDurationMs(payload.clips);
    if (totalMs <= 0) return false;

    const ctx = this.ensureAudioContext();
    if (!ctx) return false;

    // Honor browser Autoplay Policy inside user play gesture
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }

    this.tearDownActiveGraph();

    const safeStartMs = fromTimeMs >= totalMs ? 0 : Math.max(0, Math.round(fromTimeMs));
    this.totalDurationMs = totalMs;
    this.startOffsetMs = safeStartMs;
    this.anchorCtxTime = ctx.currentTime;

    const handle = scheduleTrackPlaybackGraph(
      ctx,
      ctx.destination,
      payload.tracks,
      payload.clips,
      bufferLookup,
      safeStartMs,
      payload.masterVolume,
    );

    if (this.splitter) {
      handle.limiter.connect(this.splitter);
    }

    this.activeGraph = handle;
    this.playing = true;

    const remainingMs = Math.max(50, totalMs - safeStartMs);
    this.endTimer = setTimeout(() => {
      this.endTimer = null;
      this.pause();
      this.startOffsetMs = totalMs;
      onEnded?.();
    }, remainingMs + 40);

    return true;
  }

  pause(): number {
    const currentMs = this.getCurrentTimeMs();
    this.tearDownActiveGraph();
    this.playing = false;
    this.startOffsetMs = currentMs;
    return currentMs;
  }

  seekTo(timeMs: number): void {
    this.startOffsetMs = Math.max(0, Math.round(timeMs));
    if (this.audioCtx) {
      this.anchorCtxTime = this.audioCtx.currentTime;
    }
  }

  isPlaying(): boolean {
    return this.playing;
  }

  getCurrentTimeMs(): number {
    if (!this.playing || !this.audioCtx) {
      return this.startOffsetMs;
    }
    const elapsedMs = Math.max(0, (this.audioCtx.currentTime - this.anchorCtxTime) * 1000);
    return Math.min(this.totalDurationMs, Math.round(this.startOffsetMs + elapsedMs));
  }

  /**
   * Smoothly modulates Mute, Solo, Volume, Pan, 3-Band EQ, and Master Volume during live playback
   * without restarting scheduled AudioBufferSourceNodes or causing audible clicks/pops.
   */
  updateTrackLiveParams(tracks: readonly AudioTrack[], masterVolume: number): void {
    if (!this.activeGraph || !this.audioCtx) return;
    const now = this.audioCtx.currentTime;
    const hasAnySolo = tracks.some((t) => t.solo);
    const tau = 0.015;

    this.activeGraph.masterGain.gain.setTargetAtTime(clampMasterVolume(masterVolume), now, tau);

    for (const track of tracks) {
      const nodes = this.activeGraph.trackNodes.get(track.id);
      if (!nodes) continue;

      const gain = computeEffectiveTrackGain(track, hasAnySolo);
      nodes.trackGain.gain.setTargetAtTime(gain, now, tau);
      nodes.lowFilter.gain.setTargetAtTime(clampEqDb(track.eq.lowDb), now, tau);
      nodes.midFilter.gain.setTargetAtTime(clampEqDb(track.eq.midDb), now, tau);
      nodes.highFilter.gain.setTargetAtTime(clampEqDb(track.eq.highDb), now, tau);
      if (nodes.panner) {
        nodes.panner.pan.setTargetAtTime(clampAudioPan(track.pan), now, tau);
      }
    }
  }

  getMasterLevels(): MasterVuLevels {
    if (
      !this.playing ||
      !this.leftAnalyser ||
      !this.rightAnalyser ||
      !this.leftSamples ||
      !this.rightSamples
    ) {
      return { left: 0, right: 0, peak: 0, clipped: false };
    }

    this.leftAnalyser.getFloatTimeDomainData(this.leftSamples);
    this.rightAnalyser.getFloatTimeDomainData(this.rightSamples);

    let peakL = 0;
    for (let i = 0; i < this.leftSamples.length; i += 1) {
      const v = Math.abs(this.leftSamples[i]);
      if (v > peakL) peakL = v;
    }

    let peakR = 0;
    for (let i = 0; i < this.rightSamples.length; i += 1) {
      const v = Math.abs(this.rightSamples[i]);
      if (v > peakR) peakR = v;
    }

    const peak = Math.max(peakL, peakR);
    return {
      left: Math.min(1, peakL),
      right: Math.min(1, peakR),
      peak: Math.min(1, peak),
      clipped: peak >= 0.98,
    };
  }

  revive(): void {
    this.disposed = false;
  }

  dispose(): void {
    this.disposed = true;
    this.playing = false;
    this.tearDownActiveGraph();
    try {
      this.splitter?.disconnect();
      this.leftAnalyser?.disconnect();
      this.rightAnalyser?.disconnect();
    } catch {
      // Ignore already disconnected nodes
    }
    this.splitter = null;
    this.leftAnalyser = null;
    this.rightAnalyser = null;
    this.leftSamples = null;
    this.rightSamples = null;
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      void this.audioCtx.close().catch(() => undefined);
    }
    this.audioCtx = null;
  }
}
