import { useEffect, useRef, useState, type JSX } from 'react';
import {
  AudioLines,
  Clapperboard,
  Gauge,
  Music,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Square,
  Sticker,
  Trash2,
  Type,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { FILTER_REGISTRY } from '../../../registries/filters';
import { FONT_REGISTRY, getFontDefinition } from '../../../registries/fonts';
import { countModifiedParams } from '../../adjustment';
import type { SharedBgmRecord } from '../../hub/types/project.types';
import { BUILTIN_BGM_CATALOG, SPEED_PRESETS } from '../constants/videoConfig';
import { formatTimecodeMs, getClipEffectiveDurationMs } from '../engine/timelineMath';
import type { VideoCutoutStickerItem } from '../hooks/useVideoMediaActions';
import { useVideoStore } from '../store/useVideoStore';
import type { VideoTextStyleVariant } from '../types/video.types';

export type VideoToolTab = 'clip' | 'bgm' | 'overlay' | 'color';

const TOOL_TABS: readonly { id: VideoToolTab; label: string }[] = [
  { id: 'clip', label: '剪輯' },
  { id: 'bgm', label: '配樂' },
  { id: 'overlay', label: '字貼' },
  { id: 'color', label: '調色' },
];

const TEXT_COLORS = [
  '#FFFFFF',
  '#111216',
  '#F5E6CA',
  '#E6C29F',
  '#9FB3C8',
  '#D97757',
  '#7B9683',
  '#EF4444',
] as const;

const TEXT_STYLE_OPTIONS: readonly { id: VideoTextStyleVariant; label: string }[] = [
  { id: 'plain', label: '純文字' },
  { id: 'solid', label: '實色底' },
  { id: 'glass', label: '毛玻璃' },
  { id: 'neon', label: '霓虹框' },
];

function makeOverlayId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

interface VideoToolDockProps {
  isMobile: boolean;
  isImporting: boolean;
  cutoutStickers: VideoCutoutStickerItem[];
  sharedBgmList: SharedBgmRecord[];
  initialToolHint?: 'bgm-shared' | null;
  onConsumeToolHint?: () => void;
  onSelectSharedBgm: (record: SharedBgmRecord) => void;
  onDeleteSharedBgm: (id: string) => void;
  onReadSharedBgmUrl: (record: SharedBgmRecord) => Promise<string | null>;
  onRequestImportVideo: () => void;
  onRequestImportAudio: () => void;
  onRequestImportStickerImage: () => void;
  onOpenAdjustDarkroom: () => void;
}

export function VideoToolDock({
  isMobile,
  isImporting,
  cutoutStickers,
  sharedBgmList,
  initialToolHint = null,
  onConsumeToolHint,
  onSelectSharedBgm,
  onDeleteSharedBgm,
  onReadSharedBgmUrl,
  onRequestImportVideo,
  onRequestImportAudio,
  onRequestImportStickerImage,
  onOpenAdjustDarkroom,
}: VideoToolDockProps): JSX.Element {
  const [activeTab, setActiveTab] = useState<VideoToolTab>(
    initialToolHint === 'bgm-shared' ? 'bgm' : 'clip',
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(
    initialToolHint === 'bgm-shared',
  );
  const [bgmSubTab, setBgmSubTab] = useState<'local' | 'shared' | 'builtin'>(
    initialToolHint === 'bgm-shared' ? 'shared' : 'local',
  );
  const [overlaySubTab, setOverlaySubTab] = useState<'text' | 'sticker'>('text');
  const [auditioningBgmId, setAuditioningBgmId] = useState<string | null>(null);
  const auditionAudioRef = useRef<HTMLAudioElement | null>(null);
  const auditionUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialToolHint === 'bgm-shared') {
      onConsumeToolHint?.();
    }
  }, [initialToolHint, onConsumeToolHint]);

  useEffect(() => {
    return () => {
      if (auditionAudioRef.current) {
        auditionAudioRef.current.pause();
        auditionAudioRef.current.removeAttribute('src');
        auditionAudioRef.current = null;
      }
      if (auditionUrlRef.current) {
        URL.revokeObjectURL(auditionUrlRef.current);
        auditionUrlRef.current = null;
      }
    };
  }, []);

  const stopAudition = () => {
    if (auditionAudioRef.current) {
      auditionAudioRef.current.pause();
      auditionAudioRef.current.removeAttribute('src');
      auditionAudioRef.current = null;
    }
    if (auditionUrlRef.current) {
      URL.revokeObjectURL(auditionUrlRef.current);
      auditionUrlRef.current = null;
    }
    setAuditioningBgmId(null);
  };

  const handleToggleAuditionSharedBgm = async (record: SharedBgmRecord) => {
    if (auditioningBgmId === record.id) {
      stopAudition();
      return;
    }
    stopAudition();
    const url = await onReadSharedBgmUrl(record);
    if (!url) return;
    const el = new Audio(url);
    auditionAudioRef.current = el;
    auditionUrlRef.current = url;
    el.onended = () => stopAudition();
    setAuditioningBgmId(record.id);
    void el.play().catch(() => stopAudition());
  };

  const clips = useVideoStore((s) => s.payload.clips);
  const audioClips = useVideoStore((s) => s.payload.audioClips);
  const overlays = useVideoStore((s) => s.payload.overlays);
  const adjustments = useVideoStore((s) => s.payload.adjustments);
  const styleFilterId = useVideoStore((s) => s.payload.styleFilterId);
  const styleFilterIntensity = useVideoStore((s) => s.payload.styleFilterIntensity);
  const currentTimeMs = useVideoStore((s) => s.currentTimeMs);
  const totalDurationMs = useVideoStore((s) => s.totalDurationMs);
  const selectedItem = useVideoStore((s) => s.selectedItem);

  const splitSelectedClip = useVideoStore((s) => s.splitSelectedClip);
  const setClipSpeed = useVideoStore((s) => s.setClipSpeed);
  const setClipAudio = useVideoStore((s) => s.setClipAudio);
  const removeClip = useVideoStore((s) => s.removeClip);
  const updateAudioClip = useVideoStore((s) => s.updateAudioClip);
  const removeAudioClip = useVideoStore((s) => s.removeAudioClip);
  const addOverlay = useVideoStore((s) => s.addOverlay);
  const updateOverlay = useVideoStore((s) => s.updateOverlay);
  const removeOverlay = useVideoStore((s) => s.removeOverlay);
  const resetAdjustments = useVideoStore((s) => s.resetAdjustments);
  const setStyleFilter = useVideoStore((s) => s.setStyleFilter);
  const setSelectedItem = useVideoStore((s) => s.setSelectedItem);
  const showToast = useVideoStore((s) => s.showToast);

  const selectedClip =
    selectedItem?.kind === 'clip'
      ? (clips.find((c) => c.id === selectedItem.id) ?? clips[0] ?? null)
      : (clips[0] ?? null);

  const selectedAudio =
    selectedItem?.kind === 'audio'
      ? (audioClips.find((a) => a.id === selectedItem.id) ?? audioClips[0] ?? null)
      : (audioClips[0] ?? null);

  const selectedOverlay =
    selectedItem?.kind === 'overlay'
      ? (overlays.find((o) => o.id === selectedItem.id) ?? null)
      : null;

  const modifiedAdjustmentCount = countModifiedParams(adjustments);

  const handleAddTextOverlay = () => {
    const startMs = Math.min(currentTimeMs, Math.max(0, totalDurationMs - 500));
    const endMs = Math.min(Math.max(totalDurationMs, 3000), startMs + 2500);
    const defaultFont = getFontDefinition('sans');
    addOverlay({
      id: makeOverlayId('txt'),
      kind: 'text',
      startMs,
      endMs,
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotationDeg: 0,
      opacity: 1,
      payload: {
        type: 'text',
        text: '輸入標題文字',
        fontId: defaultFont.id,
        fontFamily: defaultFont.fontFamily,
        fontSize: 56,
        color: '#FFFFFF',
        bgColor: null,
        styleVariant: 'glass',
      },
    });
    setOverlaySubTab('text');
    showToast('已加入文字覆蓋層', 'success');
  };

  const handleInsertSticker = (imageUrl: string, label: string) => {
    const startMs = Math.min(currentTimeMs, Math.max(0, totalDurationMs - 500));
    const endMs = Math.min(Math.max(totalDurationMs, 3000), startMs + 2500);
    addOverlay({
      id: makeOverlayId('stk'),
      kind: 'sticker',
      startMs,
      endMs,
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotationDeg: 0,
      opacity: 1,
      payload: {
        type: 'sticker',
        imageUrl,
        label,
      },
    });
    showToast(`已加入貼圖「${label}」`, 'success');
  };

  const renderPanelContent = (): JSX.Element => {
    if (activeTab === 'clip') {
      return (
        <div className="space-y-4">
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
                else showToast('已分割片段', 'success');
              }}
              className="min-h-[42px] px-3.5 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 disabled:opacity-35 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
              <span>分割</span>
            </button>
          </div>

          {!selectedClip ? (
            <p className="text-xs text-[#A6ABB8] leading-relaxed">
              匯入影片片段後，即可於此調整播放倍速、原音音量、靜音或修剪片段長度。
            </p>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#161922] border border-white/10 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F4F5F7] truncate">
                    {selectedClip.fileName}
                  </span>
                  <span className="font-numeric text-[11px] text-[#C5C9D4] shrink-0">
                    {formatTimecodeMs(getClipEffectiveDurationMs(selectedClip), true)}
                  </span>
                </div>
                <div className="font-numeric text-[11px] text-[#A6ABB8]">
                  {selectedClip.sourceWidth} × {selectedClip.sourceHeight}
                </div>
              </div>

              {/* Speed Controls */}
              <section className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#C5C9D4] inline-flex items-center gap-1.5">
                    <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>片段變速</span>
                  </span>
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
                        className={`min-h-[36px] rounded-lg font-numeric text-xs font-medium cursor-pointer transition-colors ${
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
              </section>

              {/* Clip Volume & Mute */}
              <section className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#C5C9D4] inline-flex items-center gap-1.5">
                    {selectedClip.muted ? (
                      <VolumeX className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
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

    if (activeTab === 'bgm') {
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#161922] border border-white/10">
            <button
              type="button"
              aria-pressed={bgmSubTab === 'local'}
              onClick={() => setBgmSubTab('local')}
              className={`min-h-[34px] rounded-lg text-[11px] font-medium cursor-pointer ${
                bgmSubTab === 'local' ? 'bg-white/18 text-white' : 'text-[#A6ABB8] hover:text-white'
              }`}
            >
              本地音訊
            </button>
            <button
              type="button"
              aria-pressed={bgmSubTab === 'shared'}
              onClick={() => setBgmSubTab('shared')}
              className={`min-h-[34px] rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                bgmSubTab === 'shared'
                  ? 'bg-white/18 text-white'
                  : 'text-[#A6ABB8] hover:text-white'
              }`}
            >
              <span>來自音樂剪輯</span>
              {sharedBgmList.length > 0 && (
                <span className="font-numeric text-[10px] opacity-80">
                  {sharedBgmList.length}
                </span>
              )}
            </button>
            <button
              type="button"
              aria-pressed={bgmSubTab === 'builtin'}
              onClick={() => setBgmSubTab('builtin')}
              className={`min-h-[34px] rounded-lg text-[11px] font-medium cursor-pointer ${
                bgmSubTab === 'builtin'
                  ? 'bg-white/18 text-white'
                  : 'text-[#A6ABB8] hover:text-white'
              }`}
            >
              精選配樂
            </button>
          </div>

          {bgmSubTab === 'shared' ? (
            sharedBgmList.length === 0 ? (
              <div className="rounded-xl bg-[#161922] border border-white/10 p-4 text-center space-y-2">
                <AudioLines
                  className="w-6 h-6 text-[#D4A373] mx-auto"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
                <p className="text-xs font-medium text-[#F4F5F7]">尚無來自音樂剪輯的配樂</p>
                <p className="text-xs text-[#A6ABB8] leading-relaxed">
                  在「音樂剪輯」完成混音並勾選「同時存為 CA Studio 影片配樂」匯出後，作品會立即出現在此清單供一鍵套用。
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {sharedBgmList.map((bgm) => {
                  const isAuditioning = auditioningBgmId === bgm.id;
                  const formatTag = bgm.mimeType === 'audio/wav' ? 'WAV' : 'MP3';
                  return (
                    <div
                      key={bgm.id}
                      className="rounded-xl bg-[#161922] border border-white/12 p-3 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#F4F5F7] truncate">
                            {bgm.title}
                          </p>
                          <div className="mt-0.5 flex items-center gap-2 text-[11px] font-numeric text-[#A6ABB8]">
                            <span>{formatTimecodeMs(bgm.durationMs)}</span>
                            <span>{formatTag}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`刪除共享配樂 ${bgm.title}`}
                          onClick={() => {
                            if (isAuditioning) stopAudition();
                            onDeleteSharedBgm(bgm.id);
                          }}
                          className="p-1.5 rounded-lg text-[#A6ABB8] hover:text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleAuditionSharedBgm(bgm)}
                          className="min-h-[36px] px-3 rounded-lg glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {isAuditioning ? (
                            <>
                              <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                              <span>停止</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                              <span>試聽</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={isImporting}
                          onClick={() => {
                            stopAudition();
                            onSelectSharedBgm(bgm);
                          }}
                          className="flex-1 min-h-[36px] px-3 rounded-lg btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                          <span>加入配樂軌</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : bgmSubTab === 'local' ? (
            <div className="space-y-3.5">
              <button
                type="button"
                disabled={isImporting}
                onClick={onRequestImportAudio}
                className="w-full min-h-[42px] px-3 rounded-xl btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                <span>匯入本地配樂（MP3 / WAV / M4A）</span>
              </button>

              {audioClips.length === 0 ? (
                <p className="text-xs text-[#A6ABB8] leading-relaxed">
                  尚未加入背景音樂。匯入音訊後可分別調整原音與配樂音量進行即時混音。
                </p>
              ) : (
                <div className="space-y-3">
                  {audioClips.map((audio) => {
                    const active = selectedAudio?.id === audio.id;
                    return (
                      <div
                        key={audio.id}
                        onClick={() => setSelectedItem({ kind: 'audio', id: audio.id })}
                        className={`rounded-xl p-3 border space-y-3 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#D4A373]/12 border-[#D4A373]/45'
                            : 'bg-[#161922] border-white/10'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#F3DEC7] truncate">
                            {audio.title}
                          </span>
                          <button
                            type="button"
                            aria-label={`移除配樂 ${audio.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              removeAudioClip(audio.id);
                            }}
                            className="p-1.5 rounded-lg text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#E6C29F]">配樂音量</span>
                            <div className="flex items-center gap-2">
                              <span className="font-numeric text-[#F4F5F7]">
                                {audio.muted ? '靜音' : `${Math.round(audio.volume * 100)}%`}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateAudioClip(audio.id, { muted: !audio.muted });
                                }}
                                className="px-2 py-0.5 rounded bg-white/10 text-[11px] text-[#F4F5F7] cursor-pointer"
                              >
                                {audio.muted ? '取消靜音' : '靜音'}
                              </button>
                            </div>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={200}
                            step={5}
                            disabled={audio.muted}
                            value={Math.round(audio.volume * 100)}
                            aria-label={`${audio.title} 音量`}
                            onChange={(e) =>
                              updateAudioClip(audio.id, { volume: Number(e.target.value) / 100 })
                            }
                            className="obsidian-slider disabled:opacity-40"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#C5C9D4]">起始時間</span>
                            <span className="font-numeric text-[#F4F5F7]">
                              {formatTimecodeMs(audio.timelineStartMs, true)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={Math.max(1000, totalDurationMs)}
                            step={100}
                            value={audio.timelineStartMs}
                            aria-label="配樂開始時間"
                            onChange={(e) =>
                              updateAudioClip(audio.id, {
                                timelineStartMs: Number(e.target.value),
                              })
                            }
                            className="obsidian-slider"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : BUILTIN_BGM_CATALOG.length === 0 ? (
            <div className="rounded-xl bg-[#161922] border border-white/10 p-4 text-center space-y-2">
              <Music className="w-6 h-6 text-[#D4A373] mx-auto" strokeWidth={1.6} aria-hidden="true" />
              <p className="text-xs font-medium text-[#F4F5F7]">無版權精選配樂庫準備中</p>
              <p className="text-xs text-[#A6ABB8] leading-relaxed">
                已預留內建音樂清單介面；目前請先切換至「本地音訊」匯入你裝置中的 MP3、WAV 或 M4A 配樂。
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {BUILTIN_BGM_CATALOG.map((track) => (
                <div
                  key={track.id}
                  className="rounded-xl bg-[#161922] border border-white/10 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#F4F5F7] truncate">{track.title}</p>
                    <p className="text-[11px] text-[#A6ABB8]">{track.moodTag}</p>
                  </div>
                  <span className="font-numeric text-[11px] text-[#C5C9D4]">
                    {formatTimecodeMs(track.durationMs)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (activeTab === 'overlay') {
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#161922] border border-white/10">
            <button
              type="button"
              aria-pressed={overlaySubTab === 'text'}
              onClick={() => setOverlaySubTab('text')}
              className={`min-h-[34px] rounded-lg text-xs font-medium cursor-pointer ${
                overlaySubTab === 'text'
                  ? 'bg-white/18 text-white'
                  : 'text-[#A6ABB8] hover:text-white'
              }`}
            >
              文字標題
            </button>
            <button
              type="button"
              aria-pressed={overlaySubTab === 'sticker'}
              onClick={() => setOverlaySubTab('sticker')}
              className={`min-h-[34px] rounded-lg text-xs font-medium cursor-pointer ${
                overlaySubTab === 'sticker'
                  ? 'bg-white/18 text-white'
                  : 'text-[#A6ABB8] hover:text-white'
              }`}
            >
              去背貼圖
            </button>
          </div>

          {overlaySubTab === 'text' ? (
            <button
              type="button"
              onClick={handleAddTextOverlay}
              className="w-full min-h-[42px] px-3 rounded-xl btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Type className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              <span>新增文字覆蓋層</span>
            </button>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                onClick={onRequestImportStickerImage}
                className="w-full min-h-[40px] px-3 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>從本機匯入 PNG 貼圖</span>
              </button>

              {cutoutStickers.length === 0 ? (
                <p className="text-xs text-[#A6ABB8] leading-relaxed">
                  尚未收藏去背貼圖。可在修圖工作室製作去背貼圖，或直接從上方匯入透明 PNG 圖片。
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {cutoutStickers.map((stk, idx) => (
                    <button
                      key={stk.id}
                      type="button"
                      onClick={() => handleInsertSticker(stk.previewUrl, `去背貼圖 ${idx + 1}`)}
                      className="aspect-square rounded-xl cutout-checkerboard border border-white/14 p-1.5 hover:border-white/40 transition-colors cursor-pointer"
                    >
                      <img
                        src={stk.previewUrl}
                        alt={`去背貼圖 ${idx + 1}`}
                        className="w-full h-full object-contain"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Selected Overlay Inspector */}
          {selectedOverlay && (
            <div className="rounded-xl bg-[#161922] border border-[#9FB3C8]/35 p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#CBD8E6]">
                  {selectedOverlay.kind === 'text' ? '編輯文字覆蓋' : '編輯貼圖覆蓋'}
                </span>
                <button
                  type="button"
                  onClick={() => removeOverlay(selectedOverlay.id)}
                  aria-label="刪除此覆蓋層"
                  className="p-1.5 rounded-lg text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {selectedOverlay.payload.type === 'text' && (
                <>
                  <textarea
                    rows={2}
                    value={selectedOverlay.payload.text}
                    aria-label="文字覆蓋內容"
                    onChange={(e) => {
                      if (selectedOverlay.payload.type !== 'text') return;
                      updateOverlay(selectedOverlay.id, {
                        payload: { ...selectedOverlay.payload, text: e.target.value },
                      });
                    }}
                    className="w-full rounded-lg bg-[#0E1015] border border-white/15 px-2.5 py-2 text-xs text-[#F4F5F7] resize-none focus:outline-none focus:border-white/40"
                  />

                  <div className="grid grid-cols-4 gap-1">
                    {TEXT_STYLE_OPTIONS.map((opt) => {
                      const active =
                        selectedOverlay.payload.type === 'text' &&
                        selectedOverlay.payload.styleVariant === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            if (selectedOverlay.payload.type !== 'text') return;
                            updateOverlay(selectedOverlay.id, {
                              payload: { ...selectedOverlay.payload, styleVariant: opt.id },
                            });
                          }}
                          className={`min-h-[32px] rounded-lg text-[11px] font-medium cursor-pointer ${
                            active
                              ? 'bg-white/22 text-white border border-white/35'
                              : 'bg-white/[0.05] text-[#C5C9D4] border border-white/10'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="video-overlay-font"
                      className="block text-[11px] text-[#C5C9D4]"
                    >
                      字體
                    </label>
                    <select
                      id="video-overlay-font"
                      value={selectedOverlay.payload.fontId}
                      onChange={(e) => {
                        if (selectedOverlay.payload.type !== 'text') return;
                        const def = getFontDefinition(e.target.value);
                        updateOverlay(selectedOverlay.id, {
                          payload: {
                            ...selectedOverlay.payload,
                            fontId: def.id,
                            fontFamily: def.fontFamily,
                          },
                        });
                      }}
                      className="w-full h-9 rounded-lg bg-[#0E1015] border border-white/15 px-2.5 text-xs text-[#F4F5F7]"
                    >
                      {FONT_REGISTRY.map((f) => (
                        <option key={f.id} value={f.id} className="bg-[#13151B]">
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {TEXT_COLORS.map((hex) => {
                      const active =
                        selectedOverlay.payload.type === 'text' &&
                        selectedOverlay.payload.color === hex;
                      return (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`文字色彩 ${hex}`}
                          onClick={() => {
                            if (selectedOverlay.payload.type !== 'text') return;
                            updateOverlay(selectedOverlay.id, {
                              payload: { ...selectedOverlay.payload, color: hex },
                            });
                          }}
                          style={{ backgroundColor: hex }}
                          className={`w-6 h-6 rounded-full border cursor-pointer ${
                            active
                              ? 'border-white scale-110 ring-2 ring-white/50'
                              : 'border-white/25'
                          }`}
                        />
                      );
                    })}
                  </div>
                </>
              )}

              {/* Time Range In / Out */}
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="block text-[11px] text-[#C5C9D4]">出現時間 (秒)</span>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, totalDurationMs / 1000)}
                    step={0.1}
                    value={Number((selectedOverlay.startMs / 1000).toFixed(1))}
                    onChange={(e) => {
                      const sec = Number(e.target.value);
                      if (Number.isFinite(sec)) {
                        updateOverlay(selectedOverlay.id, {
                          startMs: Math.round(sec * 1000),
                        });
                      }
                    }}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#0E1015] border border-white/15 font-numeric text-xs text-[#F4F5F7]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] text-[#C5C9D4]">結束時間 (秒)</span>
                  <input
                    type="number"
                    min={0.3}
                    max={Math.max(0.3, totalDurationMs / 1000)}
                    step={0.1}
                    value={Number((selectedOverlay.endMs / 1000).toFixed(1))}
                    onChange={(e) => {
                      const sec = Number(e.target.value);
                      if (Number.isFinite(sec)) {
                        updateOverlay(selectedOverlay.id, {
                          endMs: Math.round(sec * 1000),
                        });
                      }
                    }}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#0E1015] border border-white/15 font-numeric text-xs text-[#F4F5F7]"
                  />
                </label>
              </div>

              {/* Scale & Rotation */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#C5C9D4]">縮放倍率</span>
                  <span className="font-numeric text-[#F4F5F7]">
                    {Math.round(selectedOverlay.scale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={250}
                  step={5}
                  value={Math.round(selectedOverlay.scale * 100)}
                  aria-label="覆蓋層縮放倍率"
                  onChange={(e) =>
                    updateOverlay(selectedOverlay.id, { scale: Number(e.target.value) / 100 })
                  }
                  className="obsidian-slider"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#C5C9D4]">旋轉角度</span>
                  <span className="font-numeric text-[#F4F5F7]">
                    {Math.round(selectedOverlay.rotationDeg)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={1}
                  value={Math.round(selectedOverlay.rotationDeg)}
                  aria-label="覆蓋層旋轉角度"
                  onChange={(e) =>
                    updateOverlay(selectedOverlay.id, { rotationDeg: Number(e.target.value) })
                  }
                  className="obsidian-slider"
                />
              </div>
            </div>
          )}
        </div>
      );
    }

    // Tab 4: Color & Filters (reusing 15-param WebGL2 AdjustmentOverlay + FILTER_REGISTRY)
    return (
      <div className="space-y-4">
        <div className="rounded-xl bg-[#161922] border border-white/12 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#F4F5F7]">15 項專業調色引擎</span>
            {modifiedAdjustmentCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-white/14 font-numeric text-[11px] text-[#F4F5F7]">
                {modifiedAdjustmentCount} 項已調
              </span>
            )}
          </div>
          <p className="text-xs text-[#A6ABB8] leading-relaxed">
            複用 CA Studio WebGL2 調色暗房，調整曝光、色溫、高光陰影與細節，即時套用於影片預覽與匯出。
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={clips.length === 0}
              onClick={onOpenAdjustDarkroom}
              className="flex-1 min-h-[42px] px-3.5 rounded-xl btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              <span>開啟專業調色</span>
            </button>
            {modifiedAdjustmentCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  resetAdjustments();
                  showToast('已重設 15 項調色參數');
                }}
                aria-label="重設所有調色參數"
                className="min-h-[42px] px-3 rounded-xl glass-capsule text-xs text-[#C5C9D4] hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Style Filters */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <h3 className="font-semibold text-[#F4F5F7]">風格濾鏡</h3>
            {styleFilterId && (
              <span className="font-numeric text-[#C5C9D4]">{styleFilterIntensity}%</span>
            )}
          </div>

          {styleFilterId && (
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={styleFilterIntensity}
              aria-label="風格濾鏡強度"
              onChange={(e) => setStyleFilter(styleFilterId, Number(e.target.value))}
              className="obsidian-slider"
            />
          )}

          <div className="grid grid-cols-3 gap-2">
            {FILTER_REGISTRY.map((preset) => {
              const active =
                (preset.id === 'original' && styleFilterId === null) ||
                styleFilterId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={clips.length === 0 && preset.id !== 'original'}
                  aria-pressed={active}
                  onClick={() => setStyleFilter(preset.id, preset.id === 'original' ? 100 : styleFilterIntensity || 100)}
                  className={`rounded-xl px-2 py-2.5 text-center border transition-colors cursor-pointer disabled:opacity-40 ${
                    active
                      ? 'bg-white/20 border-white/40 text-white'
                      : 'bg-[#161922] border-white/10 text-[#C5C9D4] hover:text-white'
                  }`}
                >
                  <span className="block font-numeric text-[10px] opacity-75">
                    {preset.shortTag}
                  </span>
                  <span className="block mt-0.5 text-[11px] font-medium truncate">
                    {preset.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    );
  };

  // Desktop Inspector Sidebar (>= 1024px)
  if (!isMobile) {
    return (
      <aside
        aria-label="影片編輯屬性面板"
        className="w-[324px] shrink-0 border-l border-white/10 glass-chrome flex flex-col h-full overflow-hidden"
      >
        <div className="p-2.5 border-b border-white/10 grid grid-cols-4 gap-1 shrink-0">
          {TOOL_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[38px] rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/18 text-white border border-white/25'
                    : 'text-[#A6ABB8] hover:text-white border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll p-4">{renderPanelContent()}</div>
      </aside>
    );
  }

  // Mobile Bottom Glass Tool Dock + Slide-up Sheet (< 1024px)
  const handleSelectMobileTab = (tab: VideoToolTab) => {
    if (mobileDrawerOpen && activeTab === tab) {
      setMobileDrawerOpen(false);
    } else {
      setActiveTab(tab);
      setMobileDrawerOpen(true);
    }
  };

  return (
    <>
      {mobileDrawerOpen && (
        <div className="fixed inset-x-0 bottom-[68px] z-40 px-2 animate-sheet-up">
          <div className="rounded-3xl glass-sheet max-h-[52dvh] flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between shrink-0">
              <span className="text-xs font-semibold text-[#F4F5F7]">
                {TOOL_TABS.find((t) => t.id === activeTab)?.label}
              </span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="關閉工具抽屜"
                className="w-8 h-8 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto studio-scroll p-4">
              {renderPanelContent()}
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="行動版影片工具列"
        className="shrink-0 border-t border-white/10 bg-[#111319] px-2 pt-1.5 safe-bottom z-30"
      >
        <div className="flex items-center justify-around gap-1 overflow-x-auto scrollbar-none">
          <button
            type="button"
            onClick={onRequestImportVideo}
            className="min-w-[58px] min-h-[48px] px-2 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[#F4F5F7] active:bg-white/10 cursor-pointer"
          >
            <Plus className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
            <span className="text-[11px] font-medium">新增</span>
          </button>

          {(
            [
              { id: 'clip', label: '剪輯', Icon: Clapperboard },
              { id: 'bgm', label: '配樂', Icon: Music },
              { id: 'overlay', label: '字貼', Icon: Sticker },
              { id: 'color', label: '調色', Icon: SlidersHorizontal },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = mobileDrawerOpen && activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectMobileTab(id)}
                className={`min-w-[58px] min-h-[48px] px-2 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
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
    </>
  );
}
