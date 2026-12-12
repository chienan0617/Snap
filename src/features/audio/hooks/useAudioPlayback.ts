import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { AudioPlaybackEngine, MasterVuLevels } from '../engine/audioPlaybackEngine';
import { useAudioStore } from '../store/useAudioStore';

interface UseAudioPlaybackOptions {
  playbackEngineRef: MutableRefObject<AudioPlaybackEngine>;
  getBuffer: (assetId: string) => AudioBuffer | null;
  disabled?: boolean;
}

const ZERO_VU: MasterVuLevels = { left: 0, right: 0, peak: 0, clipped: false };

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

/**
 * Bridges AudioPlaybackEngine with useAudioStore, runs rAF playhead & Master VU metering,
 * applies live Mute/Solo/Volume/Pan/EQ parameter changes without pops, and binds IME-safe shortcuts.
 */
export function useAudioPlayback({
  playbackEngineRef,
  getBuffer,
  disabled = false,
}: UseAudioPlaybackOptions) {
  const [vuLevels, setVuLevels] = useState<MasterVuLevels>(ZERO_VU);

  const isPlaying = useAudioStore((s) => s.isPlaying);
  const tracks = useAudioStore((s) => s.payload.tracks);
  const clips = useAudioStore((s) => s.payload.clips);
  const masterVolume = useAudioStore((s) => s.payload.masterVolume);

  const rafRef = useRef<number | null>(null);
  const clipsSignatureRef = useRef<string>('');

  const startPlaybackFrom = useCallback(
    async (timeMs: number) => {
      const st = useAudioStore.getState();
      if (st.totalDurationMs <= 0) {
        st.setIsPlaying(false);
        return;
      }
      const startAt = timeMs >= st.totalDurationMs ? 0 : Math.max(0, Math.round(timeMs));
      st.setCurrentTimeMs(startAt);

      const started = await playbackEngineRef.current.play(
        st.payload,
        getBuffer,
        startAt,
        () => {
          useAudioStore.getState().setIsPlaying(false);
          useAudioStore.getState().setCurrentTimeMs(useAudioStore.getState().totalDurationMs);
          setVuLevels(ZERO_VU);
        },
      );

      if (started) {
        useAudioStore.getState().setIsPlaying(true);
      } else {
        useAudioStore.getState().setIsPlaying(false);
      }
    },
    [getBuffer, playbackEngineRef],
  );

  const pausePlayback = useCallback(() => {
    const pos = playbackEngineRef.current.pause();
    useAudioStore.getState().setIsPlaying(false);
    useAudioStore.getState().setCurrentTimeMs(pos);
    setVuLevels(ZERO_VU);
  }, [playbackEngineRef]);

  const togglePlay = useCallback(() => {
    const st = useAudioStore.getState();
    if (st.isPlaying) {
      pausePlayback();
    } else {
      void startPlaybackFrom(st.currentTimeMs);
    }
  }, [pausePlayback, startPlaybackFrom]);

  const seekTo = useCallback(
    (timeMs: number) => {
      const st = useAudioStore.getState();
      const clamped = Math.max(0, Math.min(st.totalDurationMs, Math.round(timeMs)));
      st.setCurrentTimeMs(clamped);
      playbackEngineRef.current.seekTo(clamped);
      if (st.isPlaying) {
        void startPlaybackFrom(clamped);
      }
    },
    [playbackEngineRef, startPlaybackFrom],
  );

  const rewind = useCallback(() => {
    seekTo(0);
  }, [seekTo]);

  // Live-modulate Mute / Solo / Volume / Pan / 3-Band EQ during playback without restarting audio
  useEffect(() => {
    if (isPlaying) {
      playbackEngineRef.current.updateTrackLiveParams(tracks, masterVolume);
    }
  }, [isPlaying, tracks, masterVolume, playbackEngineRef]);

  // Reschedule active graph cleanly if clip structure/speed/fades change while playing
  useEffect(() => {
    const sig = clips
      .map(
        (c) =>
          `${c.id}:${c.trackId}:${c.timelineStartMs}:${c.trimStartMs}:${c.trimEndMs}:${c.speed}:${c.fadeInMs}:${c.fadeOutMs}:${c.normalized}`,
      )
      .join('|');
    const prevSig = clipsSignatureRef.current;
    clipsSignatureRef.current = sig;

    if (prevSig && prevSig !== sig && useAudioStore.getState().isPlaying) {
      const pos = playbackEngineRef.current.getCurrentTimeMs();
      void startPlaybackFrom(pos);
    }
  }, [clips, playbackEngineRef, startPlaybackFrom]);

  // High-frequency rAF loop for smooth playhead tracking and stereo Master VU metering
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const engine = playbackEngineRef.current;
      if (!engine.isPlaying()) {
        rafRef.current = null;
        return;
      }
      const nextMs = engine.getCurrentTimeMs();
      useAudioStore.getState().setCurrentTimeMs(nextMs);
      setVuLevels(engine.getMasterLevels());
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying, playbackEngineRef]);

  // IME-safe keyboard shortcuts (Space, S=Split, Delete, Ctrl/Cmd+Z/Shift+Z, Arrow nudge, Home)
  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (isEditableElement(e.target)) return;

      const mod = e.metaKey || e.ctrlKey;

      if (e.code === 'Space' && !mod) {
        e.preventDefault();
        togglePlay();
        return;
      }

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        const st = useAudioStore.getState();
        if (e.shiftKey) {
          if (st.redo()) st.showToast('已重做');
        } else {
          if (st.undo()) st.showToast('已復原');
        }
        return;
      }

      if (!mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const st = useAudioStore.getState();
        const res = st.splitSelectedClip();
        if (res.ok) st.showToast('已分割音訊片段', 'success');
        else st.showToast(res.error.message, 'error');
        return;
      }

      if (!mod && (e.key === 'Delete' || e.key === 'Backspace')) {
        const st = useAudioStore.getState();
        if (st.selectedClipId) {
          e.preventDefault();
          st.removeClip(st.selectedClipId);
          st.showToast('已刪除選取片段');
        }
        return;
      }

      if (!mod && e.key === 'ArrowLeft') {
        e.preventDefault();
        const step = e.shiftKey ? 5000 : 1000;
        seekTo(useAudioStore.getState().currentTimeMs - step);
        return;
      }

      if (!mod && e.key === 'ArrowRight') {
        e.preventDefault();
        const step = e.shiftKey ? 5000 : 1000;
        seekTo(useAudioStore.getState().currentTimeMs + step);
        return;
      }

      if (!mod && e.key === 'Home') {
        e.preventDefault();
        rewind();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, rewind, seekTo, togglePlay]);

  return {
    vuLevels,
    togglePlay,
    pausePlayback,
    seekTo,
    rewind,
  };
}
