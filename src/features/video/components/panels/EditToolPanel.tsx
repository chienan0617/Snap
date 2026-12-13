import type { JSX } from 'react';
import {
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  Gauge,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  RotateCw,
  Scissors,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DEFAULT_CLIP_TRANSFORM,
  MAX_AUDIO_FADE_MS,
  MAX_TRANSITION_DURATION_MS,
  MIN_TRANSITION_DURATION_MS,
  SPEED_PRESETS,
  TRANSITION_PRESETS,
} from '../../constants/videoConfig';
import { hasActiveSpeedCurve } from '../../engine/speedCurveMath';
import { formatTimecodeMs, getClipEffectiveDurationMs } from '../../engine/timelineMath';
import { useVideoStore } from '../../store/useVideoStore';
import { SpeedCurveEditor } from '../SpeedCurveEditor';

interface EditToolPanelProps {
  isImporting: boolean;
  onRequestImportVideo: () => void;
  onSeek?: (timeMs: number) => void;
}

export function EditToolPanel({
  isImporting,
  onRequestImportVideo,
  onSeek,
}: EditToolPanelProps): JSX.Element {
  const clips = useVideoStore((s) => s.payload.clips);
  const currentTimeMs = useVideoStore((s) => s.currentTimeMs);
  const selectedItem = useVideoStore((s) => s.selectedItem);

  const splitSelectedClip = useVideoStore((s) => s.splitSelectedClip);
  const duplicateClip = useVideoStore((s) => s.duplicateClip);
  const trimClipToPlayheadAction = useVideoStore((s) => s.trimClipToPlayheadAction);
  const resetClipTrim = useVideoStore((s) => s.resetClipTrim);
  const setClipSpeed = useVideoStore((s) => s.setClipSpeed);
  const setClipSpeedCurveEnabled = useVideoStore((s) => s.setClipSpeedCurveEnabled);
  const setClipAudio = useVideoStore((s) => s.setClipAudio);
  const setClipTransform = useVideoStore((s) => s.setClipTransform);
  const resetClipTransform = useVideoStore((s) => s.resetClipTransform);
  const setClipTransition = useVideoStore((s) => s.setClipTransition);
  const applyTransitionToAllClips = useVideoStore((s) => s.applyTransitionToAllClips);
  const removeClip = useVideoStore((s) => s.removeClip);
  const showToast = useVideoStore((s) => s.showToast);

  const selectedClipIndex =
    selectedItem?.kind === 'clip'
      ? clips.findIndex((c) => c.id === selectedItem.id)
      : clips.length > 0
        ? 0
        : -1;
  const selectedClip = selectedClipIndex >= 0 ? clips[selectedClipIndex] : null;
  const hasNextClip = selectedClipIndex >= 0 && selectedClipIndex < clips.length - 1;

  const transform = selectedClip?.transform ?? DEFAULT_CLIP_TRANSFORM;
  const activeTransitionType = selectedClip?.transitionOut?.type ?? 'none';
  const activeTransitionDuration = selectedClip?.transitionOut?.durationMs ?? 500;

  return (
    <div className="space-y-4">
      {/* Primary Actions */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={isImporting}
          onClick={onRequestImportVideo}
          className="flex-1 min-h-[42px] px-3 rounded-xl btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
        >
          <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
          <span>{isImporting ? '匯入中…' : '新增影片片段'}</span>
        </button>
        <button
          type="button"
          disabled={clips.length === 0}
          onClick={() => {
            const res = splitSelectedClip(currentTimeMs);
            if (!res.ok) showToast(res.error.message, 'error');
            else showToast('已於播放頭位置分割片段', 'success');
          }}
          className="min-h-[42px] px-3.5 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 disabled:opacity-35 cursor-pointer"
        >
          <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
          <span>分割</span>
        </button>
      </div>

      {!selectedClip ? (
        <p className="text-xs text-[#A6ABB8] leading-relaxed">
          匯入影片片段後，即可於此進行分割、快速裁切、變速曲線、畫面旋轉／填滿、片段轉場與原音淡入淡出。
        </p>
      ) : (
        <div className="space-y-4">
          {/* Active Clip Summary + Quick Cut/Duplicate */}
          <div className="rounded-xl bg-[#161922] border border-white/10 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F4F5F7] truncate">
                {selectedClip.fileName}
              </span>
              <span className="font-numeric text-[11px] text-[#C5C9D4] shrink-0">
                {formatTimecodeMs(getClipEffectiveDurationMs(selectedClip), true)}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] font-numeric text-[#A6ABB8]">
              <span>
                {selectedClip.sourceWidth} × {selectedClip.sourceHeight}
              </span>
              <span>
                入 {formatTimecodeMs(selectedClip.trimStartMs, true)} · 出{' '}
                {formatTimecodeMs(selectedClip.trimEndMs, true)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const res = trimClipToPlayheadAction(selectedClip.id, 'start', currentTimeMs);
                  if (!res.ok) showToast(res.error.message, 'error');
                  else showToast('已裁切開頭至播放頭', 'success');
                }}
                className="min-h-[34px] px-2 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] text-[#F4F5F7] hover:bg-white/12 cursor-pointer"
              >
                剪前方
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = trimClipToPlayheadAction(selectedClip.id, 'end', currentTimeMs);
                  if (!res.ok) showToast(res.error.message, 'error');
                  else showToast('已裁切結尾至播放頭', 'success');
                }}
                className="min-h-[34px] px-2 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] text-[#F4F5F7] hover:bg-white/12 cursor-pointer"
              >
                剪後方
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = duplicateClip(selectedClip.id);
                  if (!res.ok) showToast(res.error.message, 'error');
                  else showToast('已複製片段', 'success');
                }}
                className="min-h-[34px] px-2 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] text-[#F4F5F7] hover:bg-white/12 inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>複製</span>
              </button>
            </div>

            {(selectedClip.trimStartMs > 0 ||
              selectedClip.trimEndMs < selectedClip.sourceDurationMs) && (
              <button
                type="button"
                onClick={() => {
                  const res = resetClipTrim(selectedClip.id);
                  if (!res.ok) showToast(res.error.message, 'error');
                  else showToast('已還原片段原始長度');
                }}
                className="w-full min-h-[32px] rounded-lg bg-white/[0.04] border border-white/10 text-[11px] text-[#C5C9D4] hover:text-white inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>還原完整修剪範圍</span>
              </button>
            )}
          </div>

          {/* Framing & Transform */}
          <section className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#F4F5F7]">畫面構圖與翻轉</span>
              <button
                type="button"
                onClick={() => {
                  resetClipTransform(selectedClip.id);
                  showToast('已重設畫面構圖');
                }}
                className="text-[11px] text-[#A6ABB8] hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>重設</span>
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              <button
                type="button"
                aria-pressed={transform.fitMode === 'contain'}
                onClick={() => setClipTransform(selectedClip.id, { fitMode: 'contain' })}
                title="完整置中（含暗房模糊背景）"
                className={`min-h-[36px] rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                  transform.fitMode === 'contain'
                    ? 'bg-white/22 text-white border border-white/35'
                    : 'bg-white/[0.05] text-[#C5C9D4] border border-white/10'
                }`}
              >
                <Minimize2 className="w-3 h-3" aria-hidden="true" />
                <span>適中</span>
              </button>
              <button
                type="button"
                aria-pressed={transform.fitMode === 'cover'}
                onClick={() => setClipTransform(selectedClip.id, { fitMode: 'cover' })}
                title="滿版填滿畫布"
                className={`min-h-[36px] rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                  transform.fitMode === 'cover'
                    ? 'bg-white/22 text-white border border-white/35'
                    : 'bg-white/[0.05] text-[#C5C9D4] border border-white/10'
                }`}
              >
                <Maximize2 className="w-3 h-3" aria-hidden="true" />
                <span>填滿</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setClipTransform(selectedClip.id, {
                    rotationDeg: (transform.rotationDeg + 90) % 360,
                  })
                }
                aria-label="順時針旋轉 90 度"
                title="旋轉 90°"
                className="min-h-[36px] rounded-lg bg-white/[0.05] border border-white/10 text-[#C5C9D4] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-pressed={transform.flipH}
                onClick={() => setClipTransform(selectedClip.id, { flipH: !transform.flipH })}
                aria-label="水平鏡像翻轉"
                title="水平翻轉"
                className={`min-h-[36px] rounded-lg flex items-center justify-center cursor-pointer ${
                  transform.flipH
                    ? 'bg-white/22 text-white border border-white/35'
                    : 'bg-white/[0.05] text-[#C5C9D4] border border-white/10'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-pressed={transform.flipV}
                onClick={() => setClipTransform(selectedClip.id, { flipV: !transform.flipV })}
                aria-label="垂直翻轉"
                title="垂直翻轉"
                className={`min-h-[36px] rounded-lg flex items-center justify-center cursor-pointer ${
                  transform.flipV
                    ? 'bg-white/22 text-white border border-white/35'
                    : 'bg-white/[0.05] text-[#C5C9D4] border border-white/10'
                }`}
              >
                <FlipVertical2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5C9D4]">畫面縮放</span>
                <span className="font-numeric text-[#F4F5F7]">
                  {Math.round(transform.scale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={100}
                max={250}
                step={5}
                value={Math.round(transform.scale * 100)}
                aria-label="影片畫面縮放比例"
                onChange={(e) =>
                  setClipTransform(selectedClip.id, { scale: Number(e.target.value) / 100 }, true)
                }
                className="obsidian-slider"
              />
            </div>
          </section>

          {/* Speed Controls (Constant Speed + Curve Speed Ramp) */}
          <section className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#F4F5F7] font-semibold inline-flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-[#C5C9D4]" aria-hidden="true" />
                <span>片段變速</span>
              </span>
              <div
                role="group"
                aria-label="變速模式切換"
                className="inline-flex items-center p-0.5 rounded-lg bg-[#161922] border border-white/10"
              >
                <button
                  type="button"
                  aria-pressed={!hasActiveSpeedCurve(selectedClip)}
                  onClick={() => {
                    if (hasActiveSpeedCurve(selectedClip)) {
                      const res = setClipSpeedCurveEnabled(selectedClip.id, false);
                      if (!res.ok) showToast(res.error.message, 'error');
                    }
                  }}
                  className={`h-6 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    !hasActiveSpeedCurve(selectedClip)
                      ? 'bg-white/20 text-white'
                      : 'text-[#A6ABB8] hover:text-white'
                  }`}
                >
                  常規
                </button>
                <button
                  type="button"
                  aria-pressed={hasActiveSpeedCurve(selectedClip)}
                  data-testid="speed-mode-curve-btn"
                  onClick={() => {
                    if (!hasActiveSpeedCurve(selectedClip)) {
                      const res = setClipSpeedCurveEnabled(selectedClip.id, true);
                      if (!res.ok) showToast(res.error.message, 'error');
                    }
                  }}
                  className={`h-6 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    hasActiveSpeedCurve(selectedClip)
                      ? 'bg-white/20 text-white'
                      : 'text-[#A6ABB8] hover:text-white'
                  }`}
                >
                  曲線
                </button>
              </div>
            </div>

            {hasActiveSpeedCurve(selectedClip) ? (
              <SpeedCurveEditor
                clip={selectedClip}
                currentTimeMs={currentTimeMs}
                onSeek={onSeek}
              />
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#A6ABB8]">定速倍率</span>
                  <span className="font-numeric text-[#F4F5F7]">{selectedClip.speed}x</span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {SPEED_PRESETS.filter((s) => [0.5, 1, 1.5, 2, 4].includes(s)).map((preset) => {
                    const active = Math.abs(selectedClip.speed - preset) < 0.01;
                    return (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          const res = setClipSpeed(selectedClip.id, preset);
                          if (!res.ok) showToast(res.error.message, 'error');
                        }}
                        className={`min-h-[34px] rounded-lg font-numeric text-xs font-medium cursor-pointer transition-colors ${
                          active
                            ? 'bg-white/22 text-white border border-white/35'
                            : 'bg-white/[0.05] text-[#C5C9D4] border border-white/10 hover:text-white'
                        }`}
                      >
                        {preset}x
                      </button>
                    );
                  })}
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={4}
                  step={0.05}
                  value={selectedClip.speed}
                  aria-label="微調片段變速倍率"
                  onChange={(e) => {
                    const res = setClipSpeed(selectedClip.id, Number(e.target.value));
                    if (!res.ok) showToast(res.error.message, 'error');
                  }}
                  className="obsidian-slider"
                />
              </div>
            )}
          </section>

          {/* Clip Transition Out */}
          {clips.length > 1 && (
            <section className="space-y-2.5 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#F4F5F7] inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#C5C9D4]" aria-hidden="true" />
                  <span>片段結尾轉場</span>
                </span>
                {hasNextClip && activeTransitionType !== 'none' && (
                  <button
                    type="button"
                    onClick={() => {
                      applyTransitionToAllClips(selectedClip.transitionOut);
                      showToast('已套用轉場至全部相鄰片段', 'success');
                    }}
                    className="text-[11px] text-[#C5C9D4] hover:text-white cursor-pointer"
                  >
                    套用全部
                  </button>
                )}
              </div>

              {!hasNextClip ? (
                <p className="text-[11px] text-[#A6ABB8]">
                  此為最後一段影片；選擇前段片段即可設定銜接轉場。
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-4 gap-1.5">
                    {TRANSITION_PRESETS.map((preset) => {
                      const active = activeTransitionType === preset.type;
                      return (
                        <button
                          key={preset.type}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setClipTransition(
                              selectedClip.id,
                              preset.type === 'none'
                                ? undefined
                                : {
                                    type: preset.type,
                                    durationMs:
                                      activeTransitionType === 'none'
                                        ? preset.defaultDurationMs
                                        : activeTransitionDuration,
                                  },
                            )
                          }
                          className={`min-h-[34px] px-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                            active
                              ? 'bg-white/22 text-white border border-white/35'
                              : 'bg-white/[0.05] text-[#C5C9D4] border border-white/10 hover:text-white'
                          }`}
                        >
                          {preset.shortLabel}
                        </button>
                      );
                    })}
                  </div>

                  {activeTransitionType !== 'none' && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#C5C9D4]">轉場時長</span>
                        <span className="font-numeric text-[#F4F5F7]">
                          {(activeTransitionDuration / 1000).toFixed(2)}s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={MIN_TRANSITION_DURATION_MS}
                        max={MAX_TRANSITION_DURATION_MS}
                        step={50}
                        value={activeTransitionDuration}
                        aria-label="轉場時長"
                        onChange={(e) =>
                          setClipTransition(selectedClip.id, {
                            type: activeTransitionType,
                            durationMs: Number(e.target.value),
                          })
                        }
                        className="obsidian-slider"
                      />
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {/* Clip Volume, Mute & Audio Fade */}
          <section className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#F4F5F7] font-semibold inline-flex items-center gap-1.5">
                {selectedClip.muted ? (
                  <VolumeX className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-[#C5C9D4]" aria-hidden="true" />
                )}
                <span>原音音量</span>
              </span>
              <div className="flex items-center gap-2">
                <span className="font-numeric text-[#F4F5F7]">
                  {selectedClip.muted ? '靜音' : `${Math.round(selectedClip.volume * 100)}%`}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setClipAudio(selectedClip.id, { muted: !selectedClip.muted })
                  }
                  className="px-2 py-0.5 rounded-md bg-white/[0.07] border border-white/12 text-[11px] text-[#F4F5F7] hover:bg-white/14 cursor-pointer"
                >
                  {selectedClip.muted ? '取消靜音' : '靜音'}
                </button>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={200}
              step={5}
              disabled={selectedClip.muted}
              value={Math.round(selectedClip.volume * 100)}
              aria-label="片段原音音量"
              onChange={(e) =>
                setClipAudio(selectedClip.id, { volume: Number(e.target.value) / 100 })
              }
              className="obsidian-slider disabled:opacity-40"
            />

            {!selectedClip.muted && (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#A6ABB8]">原音淡入</span>
                    <span className="font-numeric text-[#C5C9D4]">
                      {((selectedClip.fadeInMs ?? 0) / 1000).toFixed(1)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={MAX_AUDIO_FADE_MS}
                    step={100}
                    value={selectedClip.fadeInMs ?? 0}
                    aria-label="原音淡入時間"
                    onChange={(e) =>
                      setClipAudio(selectedClip.id, { fadeInMs: Number(e.target.value) })
                    }
                    className="obsidian-slider"
                  />
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#A6ABB8]">原音淡出</span>
                    <span className="font-numeric text-[#C5C9D4]">
                      {((selectedClip.fadeOutMs ?? 0) / 1000).toFixed(1)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={MAX_AUDIO_FADE_MS}
                    step={100}
                    value={selectedClip.fadeOutMs ?? 0}
                    aria-label="原音淡出時間"
                    onChange={(e) =>
                      setClipAudio(selectedClip.id, { fadeOutMs: Number(e.target.value) })
                    }
                    className="obsidian-slider"
                  />
                </div>
              </div>
            )}
          </section>

          <button
            type="button"
            onClick={() => {
              removeClip(selectedClip.id);
              showToast('已刪除選取片段');
            }}
            className="w-full min-h-[40px] rounded-xl bg-[#EF4444]/12 border border-[#EF4444]/30 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/22 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>刪除此片段</span>
          </button>
        </div>
      )}
    </div>
  );
}
