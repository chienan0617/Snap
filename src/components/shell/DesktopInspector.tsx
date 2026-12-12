import { X } from 'lucide-react';
import { TOOL_REGISTRY } from '../../registries/tools';
import { useEditorStore } from '../../store/useEditorStore';
import { BackgroundPanel } from '../panels/BackgroundPanel';
import { DrawPanel } from '../panels/DrawPanel';
import { FilterPanel } from '../panels/FilterPanel';
import { LayersPanel } from '../panels/LayersPanel';
import { PipPanel } from '../panels/PipPanel';
import { RatioPhotoPanel } from '../panels/RatioPhotoPanel';
import { StickerPanel } from '../panels/StickerPanel';
import { TextInspectorPanel } from '../panels/TextInspectorPanel';
import { WidgetPanel } from '../panels/WidgetPanel';

interface DesktopInspectorProps {
  onRequestUpload: () => void;
  onRequestPipUpload: () => void;
  onRequestCutoutUpload: () => void;
  onRemoveCutoutFromLibrary: (id: string) => Promise<void>;
  onOpenAdjustmentMode: () => void;
}

export function DesktopInspector({
  onRequestUpload,
  onRequestPipUpload,
  onRequestCutoutUpload,
  onRemoveCutoutFromLibrary,
  onOpenAdjustmentMode,
}: DesktopInspectorProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const desktopInspectorOpen = useEditorStore((s) => s.desktopInspectorOpen);
  const editingTextId = useEditorStore((s) => s.editingTextId);
  const setDesktopInspectorOpen = useEditorStore((s) => s.setDesktopInspectorOpen);
  const hasCanvas = useEditorStore((s) => s.doc.hasCanvas);
  const activeToolDef = TOOL_REGISTRY.find((t) => t.id === activeTool) ?? TOOL_REGISTRY[0];

  if (!desktopInspectorOpen) return null;

  return (
    <aside
      aria-label="屬性調整面板"
      aria-hidden={Boolean(editingTextId)}
      className={`w-[316px] h-full border-l border-white/10 glass-chrome flex flex-col z-20 shrink-0 animate-panel-in transition-opacity duration-150 ${
        editingTextId ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="px-5 py-3.5 border-b border-white/12 flex items-center justify-between gap-2 shrink-0">
        <h2 className="text-sm font-semibold text-[#F4F5F7]">{activeToolDef.label}</h2>
        {hasCanvas && (
          <button
            type="button"
            aria-label="關閉工具面板"
            title="關閉工具面板"
            onClick={() => setDesktopInspectorOpen(false)}
            className="w-8 h-8 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>

      <div key={activeTool} className="flex-1 overflow-y-auto studio-scroll px-5 py-4 animate-panel-in">
        {!hasCanvas ? (
          <p className="text-xs leading-relaxed text-[#C5C9D4]">
            匯入照片或建立空白漸層畫布後，即可在此調整比例、背景、文字、貼圖、筆刷與濾鏡調色。
          </p>
        ) : activeTool === 'photo' ? (
          <RatioPhotoPanel onRequestUpload={onRequestUpload} />
        ) : activeTool === 'background' ? (
          <BackgroundPanel />
        ) : activeTool === 'text' ? (
          <TextInspectorPanel />
        ) : activeTool === 'pip' ? (
          <PipPanel onRequestPipUpload={onRequestPipUpload} />
        ) : activeTool === 'sticker' ? (
          <StickerPanel
            onRequestCutoutUpload={onRequestCutoutUpload}
            onRemoveCutoutFromLibrary={onRemoveCutoutFromLibrary}
          />
        ) : activeTool === 'widget' ? (
          <WidgetPanel />
        ) : activeTool === 'draw' ? (
          <DrawPanel />
        ) : activeTool === 'filter' ? (
          <FilterPanel compact={false} onOpenAdjustmentMode={onOpenAdjustmentMode} />
        ) : (
          <LayersPanel />
        )}
      </div>
    </aside>
  );
}
