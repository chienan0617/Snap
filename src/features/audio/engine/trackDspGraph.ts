import { EQ_FREQUENCIES, EQ_MID_Q } from '../constants/audioConfig';
import type { AudioClip, AudioTrack } from '../types/audio.types';
import {
  clampAudioPan,
  clampAudioSpeed,
  clampClipFades,
  clampEqDb,
  clampMasterVolume,
  computeEffectiveTrackGain,
  getAudioClipDurationMs,
} from './audioTimelineMath';
import { computeNormalizeGain } from './peaksCalculator';

export interface TrackLiveNodes {
  lowFilter: BiquadFilterNode;
  midFilter: BiquadFilterNode;
  highFilter: BiquadFilterNode;
  panner: StereoPannerNode | null;
  trackGain: GainNode;
}

export interface ScheduledGraphHandle {
  stopAll: () => void;
  trackNodes: Map<string, TrackLiveNodes>;
  masterGain: GainNode;
  limiter: DynamicsCompressorNode;
}

/**
 * Single Source of Truth DSP graph builder shared identically by real-time AudioContext
 * playback (`AudioPlaybackEngine`) and offline mixdown (`AudioExportEngine`) per ADR-001.
 *
 * Signal flow per track:
 *   ClipSource (speed) -> ClipGain (normalize + Fade In/Out)
 *   -> LowShelf(120Hz) -> Peaking(1kHz, Q=1) -> HighShelf(8kHz)
 *   -> StereoPanner -> TrackGain (Mute/Solo/Volume)
 *   -> MasterGain -> DynamicsCompressor (Soft Limiter) -> destination
 */
export function scheduleTrackPlaybackGraph(
  ctx: BaseAudioContext,
  destination: AudioNode,
  tracks: readonly AudioTrack[],
  clips: readonly AudioClip[],
  bufferLookup: (assetId: string) => AudioBuffer | null,
  startOffsetMs: number,
  masterVolume: number,
): ScheduledGraphHandle {
  const now = ctx.currentTime;
  const startOffsetSec = Math.max(0, startOffsetMs / 1000);
  const hasAnySolo = tracks.some((t) => t.solo);

  // Master bus with gentle soft-limiter to prevent multi-track clipping distortion
  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(clampMasterVolume(masterVolume), now);

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.setValueAtTime(-1.5, now);
  limiter.knee.setValueAtTime(6, now);
  limiter.ratio.setValueAtTime(12, now);
  limiter.attack.setValueAtTime(0.003, now);
  limiter.release.setValueAtTime(0.15, now);

  masterGain.connect(limiter);
  limiter.connect(destination);

  const trackNodes = new Map<string, TrackLiveNodes>();
  const activeSources: AudioBufferSourceNode[] = [];

  for (const track of tracks) {
    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'lowshelf';
    lowFilter.frequency.setValueAtTime(EQ_FREQUENCIES.low, now);
    lowFilter.gain.setValueAtTime(clampEqDb(track.eq.lowDb), now);

    const midFilter = ctx.createBiquadFilter();
    midFilter.type = 'peaking';
    midFilter.frequency.setValueAtTime(EQ_FREQUENCIES.mid, now);
    midFilter.Q.setValueAtTime(EQ_MID_Q, now);
    midFilter.gain.setValueAtTime(clampEqDb(track.eq.midDb), now);

    const highFilter = ctx.createBiquadFilter();
    highFilter.type = 'highshelf';
    highFilter.frequency.setValueAtTime(EQ_FREQUENCIES.high, now);
    highFilter.gain.setValueAtTime(clampEqDb(track.eq.highDb), now);

    const panner =
      typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime(clampAudioPan(track.pan), now);
    }

    const trackGain = ctx.createGain();
    trackGain.gain.setValueAtTime(computeEffectiveTrackGain(track, hasAnySolo), now);

    lowFilter.connect(midFilter);
    midFilter.connect(highFilter);
    if (panner) {
      highFilter.connect(panner);
      panner.connect(trackGain);
    } else {
      highFilter.connect(trackGain);
    }
    trackGain.connect(masterGain);

    trackNodes.set(track.id, {
      lowFilter,
      midFilter,
      highFilter,
      panner,
      trackGain,
    });
  }

  for (const clip of clips) {
    const nodes = trackNodes.get(clip.trackId);
    if (!nodes) continue;

    const buffer = bufferLookup(clip.mediaAssetId);
    if (!buffer || buffer.duration <= 0) continue;

    const speed = clampAudioSpeed(clip.speed);
    const clipStartSec = Math.max(0, clip.timelineStartMs / 1000);
    const effDurationMs = getAudioClipDurationMs(clip);
    const effDurationSec = effDurationMs / 1000;
    const clipEndSec = clipStartSec + effDurationSec;

    if (effDurationSec <= 0 || clipEndSec <= startOffsetSec) {
      continue;
    }

    const elapsedIntoClipSec = Math.max(0, startOffsetSec - clipStartSec);
    const remainingEffSec = clipEndSec - Math.max(startOffsetSec, clipStartSec);
    const when = now + Math.max(0, clipStartSec - startOffsetSec);

    const trimStartSec = Math.max(0, clip.trimStartMs / 1000);
    const sourceOffsetSec = trimStartSec + elapsedIntoClipSec * speed;
    if (sourceOffsetSec >= buffer.duration) continue;

    // Web Audio start(when, offset, duration): duration is in AudioContext output seconds
    const maxPlayableEffSec = (buffer.duration - sourceOffsetSec) / speed;
    const playDurationSec = Math.min(remainingEffSec, maxPlayableEffSec);
    if (playDurationSec <= 0.001) continue;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.setValueAtTime(speed, when);

    const clipGain = ctx.createGain();
    const baseGain = clip.normalized ? computeNormalizeGain(clip.peakAmplitude) : 1.0;

    const { fadeInMs, fadeOutMs } = clampClipFades(clip.fadeInMs, clip.fadeOutMs, effDurationMs);
    const fadeInSec = fadeInMs / 1000;
    const fadeOutSec = fadeOutMs / 1000;
    const fadeOutLocalStartSec = Math.max(fadeInSec, effDurationSec - fadeOutSec);

    // Evaluate exact envelope gain at local playback start time (supports mid-fade seek)
    const evalGainAtLocal = (localSec: number): number => {
      let env = 1.0;
      if (fadeInSec > 0 && localSec < fadeInSec) {
        env *= Math.max(0.0001, localSec / fadeInSec);
      }
      if (fadeOutSec > 0 && localSec > fadeOutLocalStartSec) {
        const rem = Math.max(0, effDurationSec - localSec);
        env *= Math.max(0.0001, rem / fadeOutSec);
      }
      return baseGain * env;
    };

    const startGainVal = evalGainAtLocal(elapsedIntoClipSec);
    clipGain.gain.setValueAtTime(startGainVal, when);

    // Schedule Fade In ramp if still inside fade-in region
    if (fadeInSec > 0 && elapsedIntoClipSec < fadeInSec) {
      const fadeInEndCtxTime = when + (fadeInSec - elapsedIntoClipSec);
      clipGain.gain.linearRampToValueAtTime(baseGain, fadeInEndCtxTime);
    }

    // Schedule Fade Out ramp
    if (fadeOutSec > 0) {
      const clipEndCtxTime = when + playDurationSec;
      if (elapsedIntoClipSec < fadeOutLocalStartSec) {
        const fadeOutStartCtxTime = when + (fadeOutLocalStartSec - elapsedIntoClipSec);
        if (fadeOutStartCtxTime < clipEndCtxTime) {
          clipGain.gain.setValueAtTime(baseGain, fadeOutStartCtxTime);
          clipGain.gain.linearRampToValueAtTime(0.0001, clipEndCtxTime);
        }
      } else {
        // Started inside fade-out region -> ramp directly down to silence
        clipGain.gain.linearRampToValueAtTime(0.0001, clipEndCtxTime);
      }
    }

    source.connect(clipGain);
    clipGain.connect(nodes.lowFilter);

    source.start(when, sourceOffsetSec, playDurationSec);
    activeSources.push(source);
  }

  const stopAll = () => {
    for (const src of activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Source may have already finished naturally
      }
    }
    activeSources.length = 0;
    for (const nodes of trackNodes.values()) {
      try {
        nodes.lowFilter.disconnect();
        nodes.midFilter.disconnect();
        nodes.highFilter.disconnect();
        nodes.panner?.disconnect();
        nodes.trackGain.disconnect();
      } catch {
        // Already disconnected
      }
    }
    try {
      masterGain.disconnect();
      limiter.disconnect();
    } catch {
      // Already disconnected
    }
  };

  return {
    stopAll,
    trackNodes,
    masterGain,
    limiter,
  };
}
