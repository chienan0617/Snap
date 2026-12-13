import { useState, type JSX } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Gauge,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Waves,
  X,
} from 'lucide-react';
import { SPEED_PRESETS } from '../constants/audioConfig';
import {
  formatAudioTimecodeMs,
  getAudioClipDurationMs,
} from '../engine/audioTimelineMath';
import { useAudioStore } from '../store/useAudioStore';

type MobileInspectorTab = 'clip' | 'fade' | 'mixer';

interface AudioInspectorDockProps {
  isCompact: boolean;
  mobileSheetOpen: boolean;
  mobileActiveTab: MobileInspectorTab;
  onChangeMobileSheet: (open: boolean, tab?: MobileInspectorTab) => void;
}

function formatDb(val: number): string {
  if (Math.abs(val) < 0.05) return '0.0 dB';
  return `${val > 0 ? '+' : ''}${val.toFixed(1)} dB`;
}

function formatPan(pan: number): string {
  if (Math.abs(pan) < 0.04) return '中央 C';
  const pct = Math.round(Math.abs(pan) * 100);
  return pan < 0 ? `左 L${pct}` : `右 R${pct}`;
}

export function AudioInspectorDock({
  isCompact,
  mobileSheetOpen,
  mobileActiveTab,
  onChangeMobileSheet,
}: AudioInspectorDockProps): JSX.Element {
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);

  const tracks = useAudioStore((s) => s.payload.tracks);
  const clips = useAudioStore((s) => s.payload.clips);
  const selectedTrackId = useAudioStore((s) => s.selectedTrackId);
  const selectedClipId = useAudioStore((s) => s.selectedClipId);
  const currentTimeMs = useAudioStore((s) => s.currentTimeMs);

  const splitSelectedClip = useAudioStore((s) => s.splitSelectedClip);
  const removeClip = useAudioStore((s) => s.removeClip);
  const setClipSpeed = useAudioStore((s) => s.setClipSpeed);
  const setClipFades = useAudioStore((s) => s.setClipFades);
  const toggleClipNormalized = useAudioStore((s) => s.toggleClipNormalized);
  const moveClipAction = useAudioStore((s) => s.moveClipAction);
  const trimClipAction = useAudioStore((s) => s.trimClipAction);
  const updateTrackMixer = useAudioStore((s) => s.updateTrackMixer);
  const updateTrackEq = useAudioStore((s) => s.updateTrackEq);
  const resetTrackEq = useAudioStore((s) => s.resetTrackEq);
  const showToast = useAudioStore((s) => s.showToast);

  const selectedClip = selectedClipId
    ? (clips.find((c) => c.id === selectedClipId) ?? null)
    : null;

  const selectedTrack =
    (selectedClip ? tracks.find((t) => t.id === selectedClip.trackId) : null) ??
    tracks.find((t) => t.id === selectedTrackId) ??
    tracks[0] ??
    null;

  const selectedTrackIdx = selectedTrack
    ? tracks.findIndex((t) => t.id === selectedTrack.id)
    : -1;

  const clipEffDurationMs = selectedClip ? getAudioClipDurationMs(selectedClip) : 0;
  const maxFadeMs = Math.min(5000, Math.floor(clipEffDurationMs / 2));

  const handleSplit = () => {
    const res = splitSelectedClip(currentTimeMs);
    if (res.ok) showToast('已分割音訊片段', 'success');
    else showToast(res.error.message, 'error');
  };

  const handleNudgeClip = (deltaMs: number) => {
    if (!selectedClip) return;
    const res = moveClipAction(
      selectedClip.id,
      selectedClip.trackId,
      Math.max(0, selectedClip.timelineStartMs + deltaMs),
      true,
    );
    if (!res.ok) showToast(res.error.message, 'error');
  };

  const handleShiftClipTrack = (direction: -1 | 1) => {
    if (!selectedClip || selectedTrackIdx < 0) return;
    const nextIdx = selectedTrackIdx + direction;
    if (nextIdx < 0 || nextIdx >= tracks.length) return;
    const targetTrack = tracks[nextIdx];
    const res = moveClipAction(selectedClip.id, targetTrack.id, selectedClip.timelineStartMs, true);
    if (!res.ok) showToast(res.error.message, 'error');
  };

  const handleStepTrim = (edge: 'start' | 'end', deltaSourceMs: number) => {
    if (!selectedClip) return;
    const nextStart =
      edge === 'start' ? selectedClip.trimStartMs + deltaSourceMs : selectedClip.trimStartMs;
    const nextEnd =
      edge === 'end' ? selectedClip.trimEndMs + deltaSourceMs : selectedClip.trimEndMs;
    const res = trimClipAction(selectedClip.id, nextStart, nextEnd, {
      anchorRightEdge: edge === 'start',
      recordHistory: true,
    });
    if (!res.ok) showToast(res.error.message, 'error');
  };

  const renderClipSpeedAndActions = () => {
    if (!selectedClip) {
      return (
        <div className="py-3 text-xs text-[#A6ABB8] leading-relaxed">
          點選時間軸上的任意音訊片段，即可調整分割、倍速（0.5x–2.0x）、淡入／淡出與一鍵標準化（-1 dBFS）。
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {/* Top Row: Clip Name + Primary Quick Actions */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="min-w-0 flex items-center gap-2">
            <span className="text-xs font-semibold text-[#F4F5F7] truncate max-w-[180px]">
              {selectedClip.fileName}
            </span>
            <span className="font-numeric text-[11px] text-[#A6ABB8] shrink-0">
              {formatAudioTimecodeMs(clipEffDurationMs, true)}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={handleSplit}
              className="min-h-[34px] px-2.5 rounded-lg glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
              <span>分割</span>
            </button>

            <button
              type="button"
              aria-pressed={selectedClip.normalized}
              onClick={() => {
                toggleClipNormalized(selectedClip.id);
                showToast(
                  selectedClip.normalized ? '已關閉音量標準化' : '已套用峰值標準化 (-1 dBFS)',
                  'success',
                );
              }}
              className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                selectedClip.normalized
                  ? 'bg-[#7B9683]/28 border-[#7B9683]/60 text-[#E3EFE6]'
                  : 'bg-white/[0.06] border-white/14 text-[#C5C9D4] hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>標準化 -1dB</span>
            </button>

            <button
              type="button"
              aria-label="刪除選取片段"
              onClick={() => {
                removeClip(selectedClip.id);
                showToast('已刪除音訊片段');
              }}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#EF4444]/14 border border-[#EF4444]/32 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/24 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>刪除</span>
            </button>
          </div>
        </div>

        {/* Speed Presets + Fine Slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#C5C9D4] inline-flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
              <span>片段變速</span>
            </span>
            <span className="font-numeric text-[#F4F5F7]">{selectedClip.speed}x</span>
          </div>
          <div className="grid grid-cols-6 gap-1">
            {SPEED_PRESETS.map((preset) => {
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
                  className={`min-h-[32px] rounded-lg font-numeric text-[11px] font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/22 border-white/40 text-white'
                      : 'bg-white/[0.05] border-white/10 text-[#C5C9D4] hover:text-white'
                  }`}
                >
                  {preset}x
                </button>
              );
            })}
          </div>
        </div>

        {/* WCAG 2.2 AA Single-Pointer Position, Track Move & Trim Alternatives */}
        <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5 text-[11px]">
          <div className="flex items-center gap-1">
            <span className="text-[#A6ABB8] mr-1">位置</span>
            <button
              type="button"
              onClick={() => handleNudgeClip(-500)}
              aria-label="向左微移 0.5 秒"
              className="h-7 px-2 rounded-md bg-white/[0.06] border border-white/12 text-[#C5C9D4] hover:text-white inline-flex items-center gap-0.5 cursor-pointer"
            >
              <ArrowLeft className="w-3 h-3" aria-hidden="true" />
              <span className="font-numeric">0.5s</span>
            </button>
            <button
              type="button"
              onClick={() => handleNudgeClip(500)}
              aria-label="向右微移 0.5 秒"
              className="h-7 px-2 rounded-md bg-white/[0.06] border border-white/12 text-[#C5C9D4] hover:text-white inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span className="font-numeric">0.5s</span>
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
            {tracks.length > 1 && (
              <>
                <button
                  type="button"
                  disabled={selectedTrackIdx <= 0}
                  onClick={() => handleShiftClipTrack(-1)}
                  aria-label="移至上一條音軌"
                  className="h-7 w-7 rounded-md bg-white/[0.06] border border-white/12 text-[#C5C9D4] hover:text-white disabled:opacity-30 flex items-center justify-center cursor-pointer"
                >
                  <ArrowUp className="w-3 h-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={selectedTrackIdx >= tracks.length - 1}
                  onClick={() => handleShiftClipTrack(1)}
                  aria-label="移至下一條音軌"
                  className="h-7 w-7 rounded-md bg-white/[0.06] border border-white/12 text-[#C5C9D4] hover:text-white disabled:opacity-30 flex items-center justify-center cursor-pointer"
                >
                  <ArrowDown className="w-3 h-3" aria-hidden="true" />
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-1">
            <span className="text-[#A6ABB8] mr-1">修剪</span>
            <button
              type="button"
              onClick={() => handleStepTrim('start', 250)}
              className="h-7 px-2 rounded-md bg-white/[0.06] border border-white/12 text-[#C5C9D4] hover:text-white font-numeric cursor-pointer"
            >
              頭+0.25s
            </button>
            <button
              type="button"
              onClick={() => handleStepTrim('end', -250)}
              className="h-7 px-2 rounded-md bg-white/[0.06] border border-white/12 text-[#C5C9D4] hover:text-white font-numeric cursor-pointer"
            >
              尾-0.25s
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderClipFadeControls = () => {
    if (!selectedClip) {
      return (
        <div className="py-3 text-xs text-[#A6ABB8]">
          請先選取一個音訊片段以設定淡入／淡出曲線。
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#C5C9D4]">淡入 Fade In</span>
            <span className="font-numeric text-[#F4F5F7]">
              {(selectedClip.fadeInMs / 1000).toFixed(1)}s
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(100, maxFadeMs)}
            step={100}
            value={selectedClip.fadeInMs}
            aria-label="片段淡入秒數"
            onChange={(e) =>
              setClipFades(selectedClip.id, { fadeInMs: Number(e.target.value) }, false)
            }
            onPointerUp={(e) =>
              setClipFades(selectedClip.id, { fadeInMs: Number(e.currentTarget.value) }, true)
            }
            className="obsidian-slider !h-6"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#C5C9D4]">淡出 Fade Out</span>
            <span className="font-numeric text-[#F4F5F7]">
              {(selectedClip.fadeOutMs / 1000).toFixed(1)}s
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(100, maxFadeMs)}
            step={100}
            value={selectedClip.fadeOutMs}
            aria-label="片段淡出秒數"
            onChange={(e) =>
              setClipFades(selectedClip.id, { fadeOutMs: Number(e.target.value) }, false)
            }
            onPointerUp={(e) =>
              setClipFades(selectedClip.id, { fadeOutMs: Number(e.currentTarget.value) }, true)
            }
            className="obsidian-slider !h-6"
          />
        </div>
      </div>
    );
  };

  const renderTrackMixerAndEq = () => {
    if (!selectedTrack) return null;

    const eqChanged =
      Math.abs(selectedTrack.eq.lowDb) >= 0.1 ||
      Math.abs(selectedTrack.eq.midDb) >= 0.1 ||
      Math.abs(selectedTrack.eq.highDb) >= 0.1;

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              style={{ backgroundColor: selectedTrack.colorHex }}
              className="w-2.5 h-2.5 rounded-full shrink-0"
              aria-hidden="true"
            />
            <span className="text-xs font-semibold text-[#F4F5F7] truncate">
              {selectedTrack.name} · 混音與 3 段 EQ
            </span>
          </div>
          {eqChanged && (
            <button
              type="button"
              onClick={() => {
                resetTrackEq(selectedTrack.id);
                showToast(`已重設 ${selectedTrack.name} EQ`);
              }}
              className="h-7 px-2 rounded-lg bg-white/[0.06] border border-white/12 text-[11px] text-[#C5C9D4] hover:text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>重設 EQ</span>
            </button>
          )}
        </div>

        {/* Volume & Pan */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#C5C9D4]">軌音量</span>
              <span className="font-numeric text-[#F4F5F7]">
                {Math.round(selectedTrack.volume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={200}
              step={5}
              value={Math.round(selectedTrack.volume * 100)}
              aria-label="音軌音量"
              onChange={(e) =>
                updateTrackMixer(selectedTrack.id, { volume: Number(e.target.value) / 100 }, false)
              }
              onPointerUp={(e) =>
                updateTrackMixer(
                  selectedTrack.id,
                  { volume: Number(e.currentTarget.value) / 100 },
                  true,
                )
              }
              className="obsidian-slider !h-5"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#C5C9D4]">聲像 Pan</span>
              <span className="font-numeric text-[#F4F5F7]">{formatPan(selectedTrack.pan)}</span>
            </div>
            <input
              type="range"
              min={-100}
              max={100}
              step={5}
              value={Math.round(selectedTrack.pan * 100)}
              aria-label="音軌聲像"
              onChange={(e) =>
                updateTrackMixer(selectedTrack.id, { pan: Number(e.target.value) / 100 }, false)
              }
              onPointerUp={(e) =>
                updateTrackMixer(
                  selectedTrack.id,
                  { pan: Number(e.currentTarget.value) / 100 },
                  true,
                )
              }
              className="obsidian-slider !h-5"
            />
          </div>
        </div>

        {/* 3-Band EQ (120Hz Low / 1kHz Mid / 8kHz High) */}
        <div className="grid grid-cols-3 gap-3">
          {(
            [
              { key: 'lowDb', label: '低頻 120Hz', val: selectedTrack.eq.lowDb },
              { key: 'midDb', label: '中頻 1kHz', val: selectedTrack.eq.midDb },
              { key: 'highDb', label: '高頻 8kHz', val: selectedTrack.eq.highDb },
            ] as const
          ).map((band) => (
            <div key={band.key} className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5C9D4] truncate">{band.label}</span>
                <span className="font-numeric text-[#F4F5F7] shrink-0">
                  {formatDb(band.val)}
                </span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={band.val}
                aria-label={`${selectedTrack.name} ${band.label}`}
                onChange={(e) =>
                  updateTrackEq(selectedTrack.id, { [band.key]: Number(e.target.value) }, false)
                }
                onPointerUp={(e) =>
                  updateTrackEq(
                    selectedTrack.id,
                    { [band.key]: Number(e.currentTarget.value) },
                    true,
                  )
                }
                className="obsidian-slider !h-5"
              />
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Desktop Collapsible Bottom Inspector Dock (>= 1024px)
  if (!isCompact) {
    return (
      <section
        aria-label="音訊片段與 3 段 EQ 細調面板"
        className="shrink-0 border-t border-white/10 glass-chrome z-20"
      >
        {/* Collapse / Summary Bar */}
        <div className="px-4 h-9 border-b border-white/8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 text-xs">
            <span className="font-semibold text-[#F4F5F7]">音訊細調面板</span>
            <span className="text-[#A6ABB8] truncate">
              {selectedClip
                ? `已選取片段：${selectedClip.fileName}（${selectedClip.speed}x${selectedClip.normalized ? ' · 已標準化' : ''}）`
                : selectedTrack
                  ? `已選取音軌：${selectedTrack.name}`
                  : '尚未選取片段'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setDesktopCollapsed((c) => !c)}
            aria-expanded={!desktopCollapsed}
            className="h-7 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/12 text-[11px] font-medium text-[#C5C9D4] hover:text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <span>{desktopCollapsed ? '展開細調' : '收合面板'}</span>
            {desktopCollapsed ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {!desktopCollapsed && (
          <div className="px-4 py-3.5 grid grid-cols-12 gap-6 items-start">
            {/* Left 7 cols: Clip actions, Speed & Fade In/Out */}
            <div className="col-span-7 space-y-3 pr-5 border-r border-white/10">
              {renderClipSpeedAndActions()}
              {selectedClip && (
                <div className="pt-2 border-t border-white/8">{renderClipFadeControls()}</div>
              )}
            </div>

            {/* Right 5 cols: Track Volume/Pan + 3-Band EQ */}
            <div className="col-span-5">{renderTrackMixerAndEq()}</div>
          </div>
        )}
      </section>
    );
  }

  // Mobile Bottom Safe-Area Bar + Slide-up Glass Sheet (< 1024px)
  const toggleMobileTab = (tab: MobileInspectorTab) => {
    if (mobileSheetOpen && mobileActiveTab === tab) {
      onChangeMobileSheet(false, tab);
    } else {
      onChangeMobileSheet(true, tab);
    }
  };

  return (
    <div className="shrink-0 flex flex-col bg-[#111319] z-20">
      {mobileSheetOpen && (
        <section
          aria-label="行動版音訊細調面板"
          className="relative shrink-0 rounded-t-[20px] glass-sheet max-h-[40dvh] flex flex-col overflow-hidden animate-sheet-up"
        >
          <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between shrink-0">
            <span className="text-xs font-semibold text-[#F4F5F7]">
              {mobileActiveTab === 'clip'
                ? '片段變速與修剪'
                : mobileActiveTab === 'fade'
                  ? '淡入與淡出'
                  : '音軌混音與 3 段 EQ'}
            </span>
            <button
              type="button"
              onClick={() => onChangeMobileSheet(false)}
              aria-label="關閉細調抽屜"
              className="w-8 h-8 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-4">
            {mobileActiveTab === 'clip' && renderClipSpeedAndActions()}
            {mobileActiveTab === 'fade' && renderClipFadeControls()}
            {mobileActiveTab === 'mixer' && renderTrackMixerAndEq()}
          </div>
        </section>
      )}

      <nav
        aria-label="行動版音訊工具列"
        className="shrink-0 border-t border-white/10 bg-[#111319] px-2 pt-1.5 safe-bottom"
      >
        <div className="flex items-center justify-around gap-1">
          <button
            type="button"
            disabled={clips.length === 0}
            onClick={handleSplit}
            className="min-w-[64px] min-h-[48px] px-2 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[#F4F5F7] disabled:opacity-35 active:bg-white/10 cursor-pointer"
          >
            <Scissors className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
            <span className="text-[11px] font-medium">分割</span>
          </button>

          {(
            [
              { id: 'clip', label: '片段', Icon: Gauge },
              { id: 'fade', label: '淡化', Icon: Waves },
              { id: 'mixer', label: '混音/EQ', Icon: SlidersHorizontal },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = mobileSheetOpen && mobileActiveTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => toggleMobileTab(id)}
                className={`min-w-[64px] min-h-[48px] px-2 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? 'bg-white/16 text-white' : 'text-[#C5C9D4] active:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                <span className="text-[11px] font-medium">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
