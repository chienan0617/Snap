import { TOOL_REGISTRY } from '../../registries/tools';
import { useEditorStore } from '../../store/useEditorStore';
import { BackgroundPanel } from '../panels/BackgroundPanel';
import { DrawPanel } from '../panels/DrawPanel';
import { FilterPanel } from '../panels/FilterPanel';
import { LayersPanel } from '../panels/LayersPanel';
import { RatioPhotoPanel } from '../panels/RatioPhotoPanel';
import { StickerPanel } from '../panels/StickerPanel';
import { TextInspectorPanel } from '../panels/TextInspectorPanel';

interface DesktopInspectorProps {
  onRequestUpload: () => void;
  onRequestPipUpload: () => void;
}

export function DesktopInspector({
  onRequestUpload,
  onRequestPipUpload,
}: DesktopInspectorProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const hasCanvas = useEditorStore((s) => s.doc.hasCanvas);
  const activeToolDef = TOOL_REGISTRY.find((t) => t.id === activeTool) ?? TOOL_REGISTRY[0];

  return (
    <aside
      aria-label="屬性調整面板"
      className="w-[316px] h-full border-l border-white/10 bg-[#101116]/76 backdrop-blur-2xl flex flex-col z-20 shrink-0"
    >
      <div className="px-5 py-4 border-b border-white/10 shrink-0">
        <h2 className="text-sm font-semibold text-[#F4F5F7]">{activeToolDef.label}</h2>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll px-5 py-4">
        {!hasCanvas ? (
          <p className="text-xs leading-relaxed text-[#A6ABB8]">
            先於中央畫布匯入照片或建立空白漸層畫布，即可在此調整比例、智慧背景、繁體中文排版、貼圖卡片、平滑筆刷與濾鏡調色。
          </p>
        ) : activeTool === 'photo' ? (
          <RatioPhotoPanel onRequestUpload={onRequestUpload} />
        ) : activeTool === 'background' ? (
          <BackgroundPanel />
        ) : activeTool === 'text' ? (
          <TextInspectorPanel />
        ) : activeTool === 'sticker' ? (
          <StickerPanel onRequestPipUpload={onRequestPipUpload} />
        ) : activeTool === 'draw' ? (
          <DrawPanel />
        ) : activeTool === 'filter' ? (
          <FilterPanel />
        ) : (
          <LayersPanel />
        )}
      </div>
    </aside>
  );
}
