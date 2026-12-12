import { useState, type FormEvent, type JSX } from 'react';
import { BookmarkPlus, Check, SlidersHorizontal, Trash2 } from 'lucide-react';
import { countModifiedParams } from '../engine/mathUtils';
import { MAX_PRESET_NAME_LENGTH } from '../storage/presetRepository';
import { useAdjustmentStore } from '../store/useAdjustmentStore';
import type { AdjustmentPreset } from '../types/adjustment.types';

function formatPresetTimestamp(ts: number): string {
  try {
    const d = new Date(ts);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${m}/${day} ${hh}:${mm}`;
  } catch {
    return '';
  }
}

export function PresetManagerPanel(): JSX.Element {
  const presets = useAdjustmentStore((s) => s.presets);
  const draftParams = useAdjustmentStore((s) => s.draftParams);
  const saveCurrentAsPreset = useAdjustmentStore((s) => s.saveCurrentAsPreset);
  const applyPreset = useAdjustmentStore((s) => s.applyPreset);
  const deletePreset = useAdjustmentStore((s) => s.deletePreset);

  const [nameInput, setNameInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [appliedId, setAppliedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const currentModifiedCount = countModifiedParams(draftParams);

  const handleSave = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saving) return;

    const trimmed = nameInput.trim();
    if (!trimmed) {
      setFormError('請輸入配方名稱（不可為空白）');
      return;
    }
    if (trimmed.length > MAX_PRESET_NAME_LENGTH) {
      setFormError(`配方名稱上限為 ${MAX_PRESET_NAME_LENGTH} 字元`);
      return;
    }

    setSaving(true);
    setFormError(null);
    const res = await saveCurrentAsPreset(trimmed);
    setSaving(false);

    if (res.ok) {
      setNameInput('');
      setAppliedId(res.value.id);
      window.setTimeout(() => {
        setAppliedId((prev) => (prev === res.value.id ? null : prev));
      }, 1500);
    } else {
      setFormError(res.error.message);
    }
  };

  const handleApply = (preset: AdjustmentPreset) => {
    applyPreset(preset);
    setConfirmDeleteId(null);
    setAppliedId(preset.id);
    window.setTimeout(() => {
      setAppliedId((prev) => (prev === preset.id ? null : prev));
    }, 1200);
  };

  const handleConfirmDelete = async (id: string) => {
    const res = await deletePreset(id);
    setConfirmDeleteId(null);
    if (!res.ok) {
      setFormError(res.error.message);
    }
  };

  return (
    <div className="space-y-4">
      {/* Inline Save Current Parameters Form */}
      <form onSubmit={(e) => void handleSave(e)} className="space-y-2" noValidate>
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="adjustment-preset-name" className="font-semibold text-[#F4F5F7]">
            儲存目前調色為配方
          </label>
          <span className="font-numeric text-[11px] text-[#A6ABB8]">
            目前 {currentModifiedCount} 項參數
          </span>
        </div>

        <div className="flex items-center gap-2">
          <input
            id="adjustment-preset-name"
            data-testid="preset-name-input"
            type="text"
            maxLength={MAX_PRESET_NAME_LENGTH + 4}
            value={nameInput}
            onChange={(e) => {
              setNameInput(e.target.value);
              if (formError) setFormError(null);
            }}
            placeholder="輸入配方名稱（如：富士底片感）"
            className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-[#0B0C10] border border-white/16 text-xs text-[#F4F5F7] placeholder:text-[#A6ABB8] focus-visible:outline-2 focus-visible:outline-[#F4F5F7]"
          />
          <button
            type="submit"
            disabled={saving}
            data-testid="preset-save-btn"
            className="shrink-0 min-h-[40px] px-3.5 rounded-xl btn-primary-ivory text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
          >
            <BookmarkPlus className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>儲存</span>
          </button>
        </div>

        {formError && (
          <p
            role="alert"
            data-testid="preset-form-error"
            className="text-[11px] text-[#FCA5A5] leading-snug"
          >
            {formError}
          </p>
        )}
      </form>

      {/* Saved Presets List or Instructive Empty State */}
      <div className="space-y-2 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#C5C9D4]">我的自訂配方</span>
          <span className="font-numeric text-[11px] text-[#A6ABB8]">
            {presets.length}/50
          </span>
        </div>

        {presets.length === 0 ? (
          <div
            data-testid="preset-empty-state"
            className="rounded-xl bg-white/[0.04] border border-white/10 px-4 py-6 text-center space-y-2"
          >
            <div className="w-9 h-9 mx-auto rounded-xl bg-white/[0.07] border border-white/12 flex items-center justify-center text-[#C5C9D4]">
              <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <p className="text-xs font-medium text-[#F4F5F7]">尚未儲存自訂配方</p>
            <p className="text-[11px] leading-relaxed text-[#A6ABB8]">
              調整參數後於上方命名並點擊儲存，即可將常用光影與色彩設定保存於本機重複套用。
            </p>
          </div>
        ) : (
          <ul className="space-y-1.5" data-testid="preset-list">
            {presets.map((preset) => {
              const modCount = countModifiedParams(preset.params);
              const isJustApplied = appliedId === preset.id;
              const isConfirmingDelete = confirmDeleteId === preset.id;

              return (
                <li
                  key={preset.id}
                  data-testid={`preset-item-${preset.id}`}
                  className="rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/12 transition-colors flex items-center justify-between gap-2 px-3 py-2"
                >
                  <button
                    type="button"
                    data-testid="preset-apply-btn"
                    onClick={() => handleApply(preset)}
                    className="flex-1 min-w-0 text-left cursor-pointer py-0.5"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-[#F4F5F7] truncate">
                        {preset.name}
                      </span>
                      {isJustApplied && (
                        <Check
                          className="w-3.5 h-3.5 text-[#F4F5F7] shrink-0"
                          strokeWidth={2.2}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-[#A6ABB8] font-numeric">
                      <span>{modCount} 項參數</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatPresetTimestamp(preset.updatedAt)}</span>
                    </div>
                  </button>

                  {isConfirmingDelete ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        data-testid="preset-confirm-delete-btn"
                        onClick={() => void handleConfirmDelete(preset.id)}
                        className="min-h-[30px] px-2.5 rounded-lg bg-[#EF4444]/85 hover:bg-[#EF4444] text-[11px] font-semibold text-white cursor-pointer"
                      >
                        刪除
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[30px] px-2 rounded-lg bg-white/10 hover:bg-white/18 text-[11px] text-[#C5C9D4] cursor-pointer"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="preset-delete-btn"
                      aria-label={`刪除配方 ${preset.name}`}
                      onClick={() => setConfirmDeleteId(preset.id)}
                      className="shrink-0 w-9 h-9 rounded-lg flex items-center justify-center text-[#A6ABB8] hover:text-[#EF4444] hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
