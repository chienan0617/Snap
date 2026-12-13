import { useState, type JSX } from 'react';
import { Eye, RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  ADJUSTMENT_GROUPS,
  countModifiedParams,
  getParamsByGroup,
  type AdjustmentGroupId,
} from '../../../adjustment';
import { useVideoStore } from '../../store/useVideoStore';

interface AdjustToolPanelProps {
  onOpenAdjustDarkroom: () => void;
}

export function AdjustToolPanel({ onOpenAdjustDarkroom }: AdjustToolPanelProps): JSX.Element {
  const [group, setGroup] = useState<AdjustmentGroupId>('light');

  const clips = useVideoStore((s) => s.payload.clips);
  const adjustments = useVideoStore((s) => s.payload.adjustments);
  const comparingOriginal = useVideoStore((s) => s.comparingOriginal);

  const setAdjustments = useVideoStore((s) => s.setAdjustments);
  const resetAdjustments = useVideoStore((s) => s.resetAdjustments);
  const setComparingOriginal = useVideoStore((s) => s.setComparingOriginal);
  const showToast = useVideoStore((s) => s.showToast);

  const modifiedCount = countModifiedParams(adjustments);
  const groupParams = getParamsByGroup(group);

  return (
    <div className="space-y-4">
      {/* Full-screen WebGL2 Darkroom Launcher */}
      <div className="rounded-xl bg-[#161922] border border-white/12 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#F4F5F7]">15 項專業調色引擎</span>
          <div className="flex items-center gap-1.5">
            {modifiedCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-white/14 font-numeric text-[10px] text-[#F4F5F7]">
                已調 {modifiedCount}
              </span>
            )}
            {modifiedCount > 0 && (
              <button
                type="button"
                aria-label="長按對比原片"
                onPointerDown={() => setComparingOriginal(true)}
                onPointerUp={() => setComparingOriginal(false)}
                onPointerLeave={() => setComparingOriginal(false)}
                onPointerCancel={() => setComparingOriginal(false)}
                className={`h-7 px-2 rounded-lg text-[11px] inline-flex items-center gap-1 select-none glass-capsule cursor-pointer ${
                  comparingOriginal ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                }`}
              >
                <Eye className="w-3 h-3" aria-hidden="true" />
                <span>原片</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={clips.length === 0}
            onClick={onOpenAdjustDarkroom}
            className="flex-1 min-h-[40px] px-3 rounded-xl btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            <span>開啟全螢幕調色暗房</span>
          </button>
          {modifiedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                resetAdjustments();
                showToast('已重設全部 15 項調色參數');
              }}
              aria-label="重設所有調色參數"
              title="重設全部參數"
              className="min-h-[40px] px-3 rounded-xl glass-capsule text-xs text-[#C5C9D4] hover:text-white inline-flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Grouped 15-Parameter Real-Time Sliders */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#161922] border border-white/10">
        {ADJUSTMENT_GROUPS.map((g) => {
          const active = group === g.id;
          return (
            <button
              key={g.id}
              type="button"
              aria-pressed={active}
              onClick={() => setGroup(g.id)}
              className={`min-h-[34px] rounded-lg text-xs font-medium cursor-pointer ${
                active ? 'bg-white/18 text-white' : 'text-[#A6ABB8] hover:text-white'
              }`}
            >
              {g.labelZh}
            </button>
          );
        })}
      </div>

      <div className="space-y-3">
        {groupParams.map((meta) => {
          const value = adjustments[meta.key];
          const isModified = value !== meta.defaultValue;
          return (
            <div key={meta.key} className="space-y-0.5">
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  disabled={clips.length === 0 || !isModified}
                  onDoubleClick={() =>
                    setAdjustments({ ...adjustments, [meta.key]: meta.defaultValue }, true)
                  }
                  onClick={() => {
                    if (isModified) {
                      setAdjustments({ ...adjustments, [meta.key]: meta.defaultValue }, true);
                    }
                  }}
                  title={isModified ? `點擊重設${meta.labelZh}` : meta.labelZh}
                  className={`inline-flex items-center gap-1.5 text-left ${
                    isModified ? 'text-[#F4F5F7] font-medium cursor-pointer' : 'text-[#C5C9D4]'
                  }`}
                >
                  <span>{meta.labelZh}</span>
                  {isModified && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F4F5F7]" aria-hidden="true" />
                  )}
                </button>
                <span className="font-numeric text-[11px] text-[#F4F5F7]">
                  {value > 0 ? `+${value}` : value}
                </span>
              </div>
              <input
                type="range"
                min={meta.min}
                max={meta.max}
                step={meta.step}
                disabled={clips.length === 0}
                value={value}
                aria-label={meta.labelZh}
                onChange={(e) =>
                  setAdjustments({ ...adjustments, [meta.key]: Number(e.target.value) }, false)
                }
                onPointerUp={() => setAdjustments({ ...adjustments }, true)}
                className="obsidian-slider disabled:opacity-40"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
