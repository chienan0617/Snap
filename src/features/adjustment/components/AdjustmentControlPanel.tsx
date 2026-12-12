import type { JSX } from 'react';
import {
  ADJUSTMENT_GROUPS,
  ADJUSTMENT_PARAM_MAP,
  getParamsByGroup,
} from '../constants/adjustmentParams';
import {
  useAdjustmentStore,
  type AdjustmentTabId,
} from '../store/useAdjustmentStore';
import type { AdjustmentGroupId } from '../types/adjustment.types';
import {
  ADJUSTMENT_ICON_MAP,
  AdjustmentSliderItem,
} from './AdjustmentSliderItem';
import { PresetManagerPanel } from './PresetManagerPanel';

const TABS: ReadonlyArray<{ id: AdjustmentTabId; labelZh: string }> = [
  ...ADJUSTMENT_GROUPS,
  { id: 'presets', labelZh: '配方' },
];

export function AdjustmentControlPanel(): JSX.Element {
  const activeTab = useAdjustmentStore((s) => s.activeTab);
  const activeParam = useAdjustmentStore((s) => s.activeParam);
  const draftParams = useAdjustmentStore((s) => s.draftParams);
  const presetsCount = useAdjustmentStore((s) => s.presets.length);

  const setActiveTab = useAdjustmentStore((s) => s.setActiveTab);
  const setActiveParam = useAdjustmentStore((s) => s.setActiveParam);
  const setParamPreview = useAdjustmentStore((s) => s.setParamPreview);
  const commitParamStep = useAdjustmentStore((s) => s.commitParamStep);
  const resetParam = useAdjustmentStore((s) => s.resetParam);

  const hasGroupChanges = (group: AdjustmentGroupId): boolean =>
    getParamsByGroup(group).some((meta) => draftParams[meta.key] !== meta.defaultValue);

  const currentGroupParams =
    activeTab === 'presets' ? [] : getParamsByGroup(activeTab);
  const activeParamMeta = ADJUSTMENT_PARAM_MAP[activeParam];

  const renderTabBar = (compact: boolean) => (
    <div
      role="tablist"
      aria-label="調色參數分類"
      className={`grid grid-cols-4 gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10 ${
        compact ? '' : 'shrink-0'
      }`}
    >
      {TABS.map((tab) => {
        const selected = activeTab === tab.id;
        const showDot =
          tab.id !== 'presets' ? hasGroupChanges(tab.id) : false;

        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            data-testid={`adjustment-tab-${tab.id}`}
            aria-selected={selected}
            onClick={() => setActiveTab(tab.id)}
            className={`relative min-h-[36px] rounded-lg text-xs font-medium flex items-center justify-center gap-1 transition-all cursor-pointer ${
              selected
                ? 'bg-[#F4F5F7] text-[#0B0C10] font-semibold shadow-sm'
                : 'text-[#C5C9D4] hover:text-[#F4F5F7] hover:bg-white/[0.06]'
            }`}
          >
            <span>{tab.labelZh}</span>
            {showDot && (
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${
                  selected ? 'bg-[#D97706]' : 'bg-[#F59E0B]'
                }`}
              />
            )}
            {tab.id === 'presets' && presetsCount > 0 && !selected && (
              <span className="font-numeric text-[10px] text-[#A6ABB8]">
                {presetsCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      {/* Desktop Docked Right Obsidian Inspector (>= 768px) */}
      <aside
        aria-label="調色參數控制面板"
        data-testid="adjustment-desktop-panel"
        className="hidden md:flex w-[320px] shrink-0 h-full bg-[#111319] border-l border-white/12 flex-col"
      >
        <div className="px-4 pt-3.5 pb-3 border-b border-white/10 shrink-0">
          {renderTabBar(false)}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll px-4 py-3.5">
          {activeTab === 'presets' ? (
            <PresetManagerPanel />
          ) : (
            <div className="space-y-2.5">
              {currentGroupParams.map((meta) => (
                <AdjustmentSliderItem
                  key={meta.key}
                  meta={meta}
                  value={draftParams[meta.key]}
                  variant="desktop"
                  onChange={(val) => setParamPreview(meta.key, val)}
                  onCommit={commitParamStep}
                  onReset={() => resetParam(meta.key)}
                />
              ))}

              <p className="pt-2 text-[11px] text-[#A6ABB8] leading-relaxed">
                雙擊任一參數標籤或數值可單項歸零；長按畫布或按住空白鍵即時對比原圖。
              </p>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Frosted Bottom Glass Sheet (< 768px) */}
      <section
        aria-label="行動版調色參數抽屜"
        data-testid="adjustment-mobile-panel"
        className="md:hidden shrink-0 rounded-t-[24px] glass-sheet px-3.5 pt-3 pb-3 safe-bottom flex flex-col gap-3 max-h-[44dvh]"
      >
        {activeTab === 'presets' ? (
          <div className="flex-1 min-h-0 overflow-y-auto studio-scroll pr-0.5 max-h-[28dvh]">
            <PresetManagerPanel />
          </div>
        ) : (
          <div className="space-y-3">
            {/* Active Parameter Precision Tick-Ruler */}
            <AdjustmentSliderItem
              meta={activeParamMeta}
              value={draftParams[activeParamMeta.key]}
              variant="mobile"
              onChange={(val) => setParamPreview(activeParamMeta.key, val)}
              onCommit={commitParamStep}
              onReset={() => resetParam(activeParamMeta.key)}
            />

            {/* Horizontal 1-Tap Parameter Icon Selector Strip */}
            <div
              role="listbox"
              aria-label="選擇調整項目"
              className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5"
            >
              {currentGroupParams.map((meta) => {
                const Icon = ADJUSTMENT_ICON_MAP[meta.iconName];
                const selected = activeParam === meta.key;
                const modified = draftParams[meta.key] !== meta.defaultValue;

                return (
                  <button
                    key={meta.key}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    data-testid={`adjustment-mobile-param-${meta.key}`}
                    onClick={() => setActiveParam(meta.key)}
                    className={`relative shrink-0 min-w-[62px] min-h-[54px] px-2 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                      selected
                        ? 'glass-capsule glass-capsule-active text-white'
                        : 'bg-white/[0.04] border border-white/10 text-[#C5C9D4] hover:text-white'
                    }`}
                  >
                    <Icon className="w-[17px] h-[17px]" strokeWidth={1.75} aria-hidden="true" />
                    <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                      {meta.labelZh}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full transition-opacity ${
                        modified ? 'bg-[#F59E0B] opacity-100' : 'opacity-0'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Bottom Ergonomic Thumb-Zone Category Tabs */}
        {renderTabBar(true)}
      </section>
    </>
  );
}
