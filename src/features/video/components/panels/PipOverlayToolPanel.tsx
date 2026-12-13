import type { JSX } from 'react';
import {
  Copy,
  Crosshair,
  Film,
  ImagePlus,
  Layers,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { StudioAssetItem } from '../../../hub/storage/studioAssetVault';
import { PIP_BLEND_OPTIONS, PIP_MASK_OPTIONS } from '../../constants/videoConfig';
import { useVideoStore } from '../../store/useVideoStore';

interface PipOverlayToolPanelProps {
  isImporting: boolean;
  vaultPhotos: StudioAssetItem[];
  onRequestImportPipVideo: () => void;
  onRequestImportPipImage: () => void;
  onSelectVaultPhoto: (item: StudioAssetItem) => void;
}

export function PipOverlayToolPanel({
  isImporting,
  vaultPhotos,
  onRequestImportPipVideo,
  onRequestImportPipImage,
  onSelectVaultPhoto,
}: PipOverlayToolPanelProps): JSX.Element {
  const pipTracks = useVideoStore((s) => s.payload.pipTracks);
  const totalDurationMs = useVideoStore((s) => s.totalDurationMs);
  const selectedItem = useVideoStore((s) => s.selectedItem);

  const updatePipClip = useVideoStore((s) => s.updatePipClip);
  const duplicatePipClip = useVideoStore((s) => s.duplicatePipClip);
  const removePipClip = useVideoStore((s) => s.removePipClip);
  const setSelectedItem = useVideoStore((s) => s.setSelectedItem);
  const showToast = useVideoStore((s) => s.showToast);

  const selectedPip =
    selectedItem?.kind === 'pip'
      ? (pipTracks.find((p) => p.id === selectedItem.id) ?? null)
      : (pipTracks[0] ?? null);

  return (
    <div className="space-y-4">
      {/* Add Video or Image Overlay */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={isImporting}
          onClick={onRequestImportPipVideo}
          className="min-h-[42px] px-2.5 rounded-xl btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
        >
          <Film className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
          <span>新增重疊影片</span>
        </button>
        <button
          type="button"
          disabled={isImporting}
          onClick={onRequestImportPipImage}
          className="min-h-[42px] px-2.5 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
        >
          <ImagePlus className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
          <span>新增重疊圖片</span>
        </button>
      </div>

      {/* Vault Photos Quick Insert */}
      {vaultPhotos.length > 0 && (
        <section className="space-y-2">
          <span className="block text-[11px] font-medium text-[#C5C9D4]">
            從修圖工作室作品加入重疊
          </span>
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
            {vaultPhotos.slice(0, 8).map((photo) => (
              <button
                key={photo.id}
                type="button"
                disabled={isImporting}
                onClick={() => onSelectVaultPhoto(photo)}
                title={`加入修圖作品「${photo.title}」`}
                className="shrink-0 w-14 h-14 rounded-xl overflow-hidden border border-white/15 hover:border-white/45 bg-[#161922] cursor-pointer"
              >
                {photo.thumbnailUrl ? (
                  <img
                    src={photo.thumbnailUrl}
                    alt={photo.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-[10px] text-[#A6ABB8] px-1 truncate block">
                    {photo.title}
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Active PiP List */}
      {pipTracks.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {pipTracks.map((pip) => {
            const active = selectedPip?.id === pip.id;
            return (
              <button
                key={pip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedItem({ kind: 'pip', id: pip.id })}
                className={`min-h-[32px] max-w-full px-3 rounded-full text-xs truncate cursor-pointer glass-capsule ${
                  active ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                }`}
              >
                {pip.fileName}
              </button>
            );
          })}
        </div>
      )}

      {!selectedPip ? (
        <div className="rounded-xl bg-[#161922] border border-white/10 p-4 text-center space-y-2">
          <Layers className="w-6 h-6 text-[#7B9683] mx-auto" strokeWidth={1.6} aria-hidden="true" />
          <p className="text-xs font-medium text-[#F4F5F7]">畫中畫與多圖層重疊</p>
          <p className="text-xs text-[#A6ABB8] leading-relaxed">
            可將另一段影片或照片疊加在主影片上方，自由設定圓角／圓形遮罩、濾色／覆蓋混合模式，並直接拖曳擺放位置。
          </p>
        </div>
      ) : (
        <div className="space-y-3.5 pt-2 border-t border-white/10">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#F4F5F7] truncate">
              {selectedPip.fileName}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label="置中重疊圖層"
                title="置中"
                onClick={() => updatePipClip(selectedPip.id, { x: 0.5, y: 0.5 })}
                className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="複製重疊圖層"
                title="複製"
                onClick={() => {
                  duplicatePipClip(selectedPip.id);
                  showToast('已複製重疊圖層', 'success');
                }}
                className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="移除此重疊圖層"
                title="刪除"
                onClick={() => {
                  removePipClip(selectedPip.id);
                  showToast('已移除重疊素材');
                }}
                className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Mask Shape */}
          <div className="space-y-1.5">
            <span className="block text-[11px] text-[#C5C9D4]">形狀遮罩</span>
            <div className="grid grid-cols-3 gap-1.5">
              {PIP_MASK_OPTIONS.map((opt) => {
                const active = selectedPip.maskShape === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updatePipClip(selectedPip.id, { maskShape: opt.id })}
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
          </div>

          {/* Blend Mode */}
          <div className="space-y-1.5">
            <span className="block text-[11px] text-[#C5C9D4]">混合模式</span>
            <div className="grid grid-cols-5 gap-1">
              {PIP_BLEND_OPTIONS.map((opt) => {
                const active = selectedPip.blendMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updatePipClip(selectedPip.id, { blendMode: opt.id })}
                    className={`min-h-[32px] px-1 rounded-lg text-[10px] font-medium cursor-pointer ${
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
          </div>

          {/* Border & Shadow toggles */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={selectedPip.borderEnabled}
              onClick={() =>
                updatePipClip(selectedPip.id, { borderEnabled: !selectedPip.borderEnabled })
              }
              className={`min-h-[34px] rounded-lg text-xs font-medium cursor-pointer ${
                selectedPip.borderEnabled
                  ? 'bg-white/20 text-white border border-white/35'
                  : 'bg-white/[0.05] text-[#C5C9D4] border border-white/10'
              }`}
            >
              白框邊線：{selectedPip.borderEnabled ? '開' : '關'}
            </button>
            <button
              type="button"
              aria-pressed={selectedPip.shadowEnabled}
              onClick={() =>
                updatePipClip(selectedPip.id, { shadowEnabled: !selectedPip.shadowEnabled })
              }
              className={`min-h-[34px] rounded-lg text-xs font-medium cursor-pointer ${
                selectedPip.shadowEnabled
                  ? 'bg-white/20 text-white border border-white/35'
                  : 'bg-white/[0.05] text-[#C5C9D4] border border-white/10'
              }`}
            >
              立體陰影：{selectedPip.shadowEnabled ? '開' : '關'}
            </button>
          </div>

          {/* Scale / Rotation / Opacity */}
          <div className="space-y-2">
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5C9D4]">畫面大小</span>
                <span className="font-numeric text-[#F4F5F7]">
                  {Math.round(selectedPip.scale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={15}
                max={150}
                step={2}
                value={Math.round(selectedPip.scale * 100)}
                aria-label="重疊畫面大小"
                onChange={(e) =>
                  updatePipClip(selectedPip.id, { scale: Number(e.target.value) / 100 })
                }
                className="obsidian-slider"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#C5C9D4]">旋轉</span>
                  <span className="font-numeric text-[#F4F5F7]">
                    {Math.round(selectedPip.rotationDeg)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={1}
                  value={Math.round(selectedPip.rotationDeg)}
                  aria-label="重疊旋轉角度"
                  onChange={(e) =>
                    updatePipClip(selectedPip.id, { rotationDeg: Number(e.target.value) })
                  }
                  className="obsidian-slider"
                />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#C5C9D4]">不透明度</span>
                  <span className="font-numeric text-[#F4F5F7]">
                    {Math.round(selectedPip.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={2}
                  value={Math.round(selectedPip.opacity * 100)}
                  aria-label="重疊不透明度"
                  onChange={(e) =>
                    updatePipClip(selectedPip.id, { opacity: Number(e.target.value) / 100 })
                  }
                  className="obsidian-slider"
                />
              </div>
            </div>
          </div>

          {/* Video PiP Audio */}
          {selectedPip.mediaKind === 'video' && (
            <div className="space-y-1 pt-1 border-t border-white/10">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5C9D4] inline-flex items-center gap-1">
                  {selectedPip.muted ? (
                    <VolumeX className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>重疊影片音量</span>
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-numeric text-[#F4F5F7]">
                    {selectedPip.muted ? '靜音' : `${Math.round(selectedPip.volume * 100)}%`}
                  </span>
                  <button
                    type="button"
                    onClick={() => updatePipClip(selectedPip.id, { muted: !selectedPip.muted })}
                    className="px-2 py-0.5 rounded bg-white/10 text-[11px] text-[#F4F5F7] cursor-pointer"
                  >
                    {selectedPip.muted ? '取消靜音' : '靜音'}
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                step={5}
                disabled={selectedPip.muted}
                value={Math.round(selectedPip.volume * 100)}
                aria-label="重疊影片音量"
                onChange={(e) =>
                  updatePipClip(selectedPip.id, { volume: Number(e.target.value) / 100 })
                }
                className="obsidian-slider disabled:opacity-40"
              />
            </div>
          )}

          {/* Timing In / Out */}
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="block text-[11px] text-[#C5C9D4]">出現時間 (秒)</span>
              <input
                type="number"
                min={0}
                max={Math.max(0, totalDurationMs / 1000)}
                step={0.1}
                value={Number((selectedPip.startMs / 1000).toFixed(1))}
                onChange={(e) => {
                  const sec = Number(e.target.value);
                  if (Number.isFinite(sec)) {
                    updatePipClip(selectedPip.id, { startMs: Math.round(sec * 1000) });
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
                value={Number((selectedPip.endMs / 1000).toFixed(1))}
                onChange={(e) => {
                  const sec = Number(e.target.value);
                  if (Number.isFinite(sec)) {
                    updatePipClip(selectedPip.id, { endMs: Math.round(sec * 1000) });
                  }
                }}
                className="w-full h-9 px-2.5 rounded-lg bg-[#0E1015] border border-white/15 font-numeric text-xs text-[#F4F5F7]"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
