import { useEffect, useRef, useState, type ChangeEvent, type JSX } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Film,
  FolderKanban,
  Image as ImageIcon,
  LayoutTemplate,
  LineChart,
  Loader2,
  Music,
  PieChart,
  Plus,
  Shapes,
  Sparkles,
  Table2,
  Type,
  Upload,
} from 'lucide-react';
import {
  studioAssetVault,
  type StudioAssetCategory,
  type StudioAssetItem,
} from '../../hub/storage/studioAssetVault';
import {
  DEFAULT_ELEMENT_ANIMATION,
  SLIDE_FONTS,
  SLIDE_THEME_LIST,
  SLIDE_THEMES,
} from '../constants/slideConfig';
import { SLIDE_TEMPLATES } from '../constants/slideTemplates';
import { getSlideLogicalSize } from '../engine/slideGeometry';
import {
  extractVideoPosterAndDuration,
  imageFileToDataUrl,
  saveSlideMediaFile,
} from '../engine/slidesMediaStorage';
import { useSlidesStore } from '../store/useSlidesStore';
import type {
  ChartKind,
  ChartSlideElement,
  ImageSlideElement,
  MediaSlideElement,
  ShapeKind,
  ShapeSlideElement,
  SlideThemeId,
  TableSlideElement,
  TextSlideElement,
} from '../types/slides.types';

export type DrawerCategoryId = 'templates' | 'text' | 'shapes' | 'data' | 'vault';

const RAIL_TABS: ReadonlyArray<{
  id: DrawerCategoryId;
  label: string;
  icon: typeof LayoutTemplate;
}> = [
  { id: 'templates', label: '範本', icon: LayoutTemplate },
  { id: 'text', label: '文字', icon: Type },
  { id: 'shapes', label: '形狀', icon: Shapes },
  { id: 'data', label: '圖表', icon: BarChart3 },
  { id: 'vault', label: '素材', icon: FolderKanban },
];

const VAULT_SUBTABS: ReadonlyArray<{
  id: StudioAssetCategory;
  label: string;
  emptyHint: string;
}> = [
  {
    id: 'stickers',
    label: '去背貼圖',
    emptyHint: '尚未製作去背貼圖，可前往「修圖工作室」建立 AI 去背貼圖後直接在此插入。',
  },
  {
    id: 'photos',
    label: '修圖作品',
    emptyHint: '尚無修圖工作室草稿，或直接點上方按鈕上傳本機圖片。',
  },
  {
    id: 'videos',
    label: '影片',
    emptyHint: '尚無影片剪輯素材，可從上方上傳本機影片至投影片。',
  },
  {
    id: 'audio',
    label: '配樂',
    emptyHint: '尚無共享配樂，可於「音樂剪輯」匯出共享配樂或直接上傳本機音檔。',
  },
];

function uid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export interface StudioAssetDrawerProps {
  /** Compact sheet mode for Mobile / Tablet bottom drawers */
  embeddedInSheet?: boolean;
  onItemInserted?: () => void;
}

export function StudioAssetDrawer({
  embeddedInSheet = false,
  onItemInserted,
}: StudioAssetDrawerProps): JSX.Element {
  const [activeTab, setActiveTab] = useState<DrawerCategoryId>('templates');
  const [collapsed, setCollapsed] = useState(false);
  const [vaultCategory, setVaultCategory] = useState<StudioAssetCategory>('stickers');
  const [vaultItems, setVaultItems] = useState<StudioAssetItem[]>([]);
  const [loadingVault, setLoadingVault] = useState(false);
  const [uploading, setUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const projectId = useSlidesStore((s) => s.projectId);
  const aspectRatio = useSlidesStore((s) => s.aspectRatio);
  const themeId = useSlidesStore((s) => s.themeId);
  const setThemeId = useSlidesStore((s) => s.setThemeId);
  const applyTemplateToCurrentSlide = useSlidesStore((s) => s.applyTemplateToCurrentSlide);
  const addSlideFromTemplate = useSlidesStore((s) => s.addSlideFromTemplate);
  const addElement = useSlidesStore((s) => s.addElement);
  const setError = useSlidesStore((s) => s.setError);

  const theme = SLIDE_THEMES[themeId];
  const logicalSize = getSlideLogicalSize(aspectRatio);

  useEffect(() => {
    if (activeTab !== 'vault') return;
    let mounted = true;
    const load = async () => {
      setLoadingVault(true);
      const list = await studioAssetVault.listByCategory(vaultCategory);
      if (mounted) {
        setVaultItems(list);
        setLoadingVault(false);
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, [activeTab, vaultCategory]);

  const insertTextPreset = (preset: {
    name: string;
    text: string;
    fontSize: number;
    fontWeight: 400 | 600 | 700;
    fontIndex?: number;
    listStyle?: TextSlideElement['listStyle'];
  }) => {
    const font = SLIDE_FONTS[preset.fontIndex ?? 0] ?? SLIDE_FONTS[0];
    const w = Math.round(logicalSize.width * 0.52);
    const h = Math.round(Math.max(110, preset.fontSize * 2.8));
    const el: TextSlideElement = {
      id: uid('el_txt'),
      name: preset.name,
      type: 'text',
      groupId: null,
      x: Math.round((logicalSize.width - w) / 2),
      y: Math.round((logicalSize.height - h) / 2),
      width: w,
      height: h,
      rotationDeg: 0,
      opacity: 1,
      zIndex: 1,
      locked: false,
      hidden: false,
      animation: { ...DEFAULT_ELEMENT_ANIMATION },
      text: preset.text,
      fontId: font.id,
      fontFamily: font.fontFamily,
      fontSize: preset.fontSize,
      fontWeight: preset.fontWeight,
      italic: false,
      underline: false,
      align: 'left',
      listStyle: preset.listStyle ?? 'none',
      color: theme.inkPrimary,
      backgroundColor: null,
      lineHeight: 1.4,
      shadow: false,
    };
    addElement(el);
    onItemInserted?.();
  };

  const insertShape = (shapeKind: ShapeKind, label: string) => {
    const isLine = shapeKind === 'line';
    const isArrow = shapeKind === 'arrow';
    const isGlass = shapeKind === 'glass-card';
    const w = isLine ? 460 : isArrow ? 300 : isGlass ? 560 : 340;
    const h = isLine ? 12 : isArrow ? 96 : isGlass ? 320 : shapeKind === 'circle' ? 300 : 220;

    const el: ShapeSlideElement = {
      id: uid('el_shp'),
      name: label,
      type: 'shape',
      groupId: null,
      x: Math.round((logicalSize.width - w) / 2),
      y: Math.round((logicalSize.height - h) / 2),
      width: w,
      height: h,
      rotationDeg: 0,
      opacity: 1,
      zIndex: 1,
      locked: false,
      hidden: false,
      animation: { ...DEFAULT_ELEMENT_ANIMATION },
      shapeKind,
      fillColor: isGlass
        ? theme.glassFill
        : isLine
          ? theme.accentPrimary
          : theme.surfaceFill,
      strokeColor: isGlass
        ? theme.glassBorder
        : isLine
          ? theme.accentPrimary
          : theme.accentPrimary,
      strokeWidth: isLine ? 5 : 2,
      borderRadius: shapeKind === 'rect' ? 0 : isGlass ? 24 : 18,
      glassBlurPx: isGlass ? 22 : undefined,
    };
    addElement(el);
    onItemInserted?.();
  };

  const insertTable = () => {
    const w = Math.round(logicalSize.width * 0.56);
    const h = Math.round(logicalSize.height * 0.34);
    const el: TableSlideElement = {
      id: uid('el_tbl'),
      name: '數據表格',
      type: 'table',
      groupId: null,
      x: Math.round((logicalSize.width - w) / 2),
      y: Math.round((logicalSize.height - h) / 2),
      width: w,
      height: h,
      rotationDeg: 0,
      opacity: 1,
      zIndex: 1,
      locked: false,
      hidden: false,
      animation: { ...DEFAULT_ELEMENT_ANIMATION },
      rows: 3,
      cols: 3,
      cells: [
        ['指標項目', '本季', '目標'],
        ['曝光觸及', '128K', '150K'],
        ['互動轉換', '4.8%', '5.5%'],
      ],
      headerRow: true,
      headerBgColor: theme.tableHeaderBg,
      cellBgColor: theme.tableCellBg,
      textColor: theme.inkPrimary,
      borderColor: theme.tableBorder,
    };
    addElement(el);
    onItemInserted?.();
  };

  const insertChart = (chartKind: ChartKind) => {
    const w = Math.round(logicalSize.width * 0.52);
    const h = Math.round(logicalSize.height * 0.44);
    const titleMap: Record<ChartKind, string> = {
      bar: '季度表現柱狀圖',
      line: '成長趨勢折線圖',
      pie: '類別占比圓餅圖',
    };
    const el: ChartSlideElement = {
      id: uid('el_cht'),
      name: titleMap[chartKind],
      type: 'chart',
      groupId: null,
      x: Math.round((logicalSize.width - w) / 2),
      y: Math.round((logicalSize.height - h) / 2),
      width: w,
      height: h,
      rotationDeg: 0,
      opacity: 1,
      zIndex: 1,
      locked: false,
      hidden: false,
      animation: { ...DEFAULT_ELEMENT_ANIMATION },
      chartKind,
      title: titleMap[chartKind],
      labels: ['Q1', 'Q2', 'Q3', 'Q4'],
      values: [32, 48, 66, 92],
      colors: [...theme.chartPalette],
      showLegend: chartKind === 'pie',
      labelColor: theme.inkSecondary,
    };
    addElement(el);
    onItemInserted?.();
  };

  const handleInsertVaultItem = async (item: StudioAssetItem) => {
    if (item.category === 'stickers' || item.category === 'photos') {
      const url = await item.resolveMediaUrl();
      if (!url) {
        setError({
          code: 'ASSET_NOT_FOUND',
          message: `無法載入素材「${item.title}」，可能已被移除。`,
          recoverable: true,
        });
        return;
      }
      const w = item.category === 'stickers' ? 380 : 640;
      const h = item.category === 'stickers' ? 380 : 480;
      const el: ImageSlideElement = {
        id: uid('el_img'),
        name: item.title,
        type: 'image',
        groupId: null,
        x: Math.round((logicalSize.width - w) / 2),
        y: Math.round((logicalSize.height - h) / 2),
        width: w,
        height: h,
        rotationDeg: 0,
        opacity: 1,
        zIndex: 1,
        locked: false,
        hidden: false,
        animation: { ...DEFAULT_ELEMENT_ANIMATION },
        src: url,
        mediaAssetId: item.mediaAssetId,
        mediaOrigin: item.category === 'stickers' ? 'vault-sticker' : 'vault-photo',
        isSticker: item.category === 'stickers',
        fit: 'contain',
        borderRadius: item.category === 'stickers' ? 0 : 16,
      };
      addElement(el);
      onItemInserted?.();
      return;
    }

    if (item.category === 'videos') {
      const w = 680;
      const h = 384;
      const el: MediaSlideElement = {
        id: uid('el_vid'),
        name: item.title,
        type: 'video',
        groupId: null,
        x: Math.round((logicalSize.width - w) / 2),
        y: Math.round((logicalSize.height - h) / 2),
        width: w,
        height: h,
        rotationDeg: 0,
        opacity: 1,
        zIndex: 1,
        locked: false,
        hidden: false,
        animation: { ...DEFAULT_ELEMENT_ANIMATION },
        mediaAssetId: item.mediaAssetId,
        mediaOrigin: 'vault-video',
        sourceProjectId: item.sourceProjectId,
        fileName: item.title,
        posterDataUrl: item.thumbnailUrl,
        durationMs: item.durationMs,
        autoplayInPresent: true,
        loop: false,
        muted: false,
      };
      addElement(el);
      onItemInserted?.();
      return;
    }

    // Audio from Shared BGM
    const w = 480;
    const h = 112;
    const el: MediaSlideElement = {
      id: uid('el_aud'),
      name: item.title,
      type: 'audio',
      groupId: null,
      x: Math.round((logicalSize.width - w) / 2),
      y: Math.round(logicalSize.height - h - 96),
      width: w,
      height: h,
      rotationDeg: 0,
      opacity: 1,
      zIndex: 1,
      locked: false,
      hidden: false,
      animation: { ...DEFAULT_ELEMENT_ANIMATION },
      mediaAssetId: item.mediaAssetId,
      mediaOrigin: 'vault-audio',
      fileName: item.title,
      durationMs: item.durationMs,
      autoplayInPresent: true,
      loop: true,
      muted: false,
    };
    addElement(el);
    onItemInserted?.();
  };

  const handleLocalFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    try {
      if (file.type.startsWith('image/')) {
        const res = await imageFileToDataUrl(file);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        const maxW = Math.round(logicalSize.width * 0.5);
        const maxH = Math.round(logicalSize.height * 0.6);
        const scale = Math.min(maxW / Math.max(1, res.value.width), maxH / Math.max(1, res.value.height), 1);
        const w = Math.max(160, Math.round(res.value.width * scale));
        const h = Math.max(120, Math.round(res.value.height * scale));
        const el: ImageSlideElement = {
          id: uid('el_img'),
          name: file.name,
          type: 'image',
          groupId: null,
          x: Math.round((logicalSize.width - w) / 2),
          y: Math.round((logicalSize.height - h) / 2),
          width: w,
          height: h,
          rotationDeg: 0,
          opacity: 1,
          zIndex: 1,
          locked: false,
          hidden: false,
          animation: { ...DEFAULT_ELEMENT_ANIMATION },
          src: res.value.dataUrl,
          mediaOrigin: 'inline',
          isSticker: false,
          fit: 'contain',
          borderRadius: 12,
        };
        addElement(el);
        onItemInserted?.();
        return;
      }

      if ((file.type.startsWith('video/') || file.type.startsWith('audio/')) && projectId) {
        const saved = await saveSlideMediaFile(projectId, file);
        if (!saved.ok) {
          setError(saved.error);
          return;
        }
        if (file.type.startsWith('video/')) {
          const tempUrl = URL.createObjectURL(file);
          const meta = await extractVideoPosterAndDuration(tempUrl);
          URL.revokeObjectURL(tempUrl);
          const el: MediaSlideElement = {
            id: uid('el_vid'),
            name: saved.value.fileName,
            type: 'video',
            groupId: null,
            x: Math.round((logicalSize.width - 680) / 2),
            y: Math.round((logicalSize.height - 384) / 2),
            width: 680,
            height: 384,
            rotationDeg: 0,
            opacity: 1,
            zIndex: 1,
            locked: false,
            hidden: false,
            animation: { ...DEFAULT_ELEMENT_ANIMATION },
            mediaAssetId: saved.value.assetId,
            mediaOrigin: 'slides-opfs',
            sourceProjectId: projectId,
            fileName: saved.value.fileName,
            posterDataUrl: meta.posterDataUrl,
            durationMs: meta.durationMs,
            autoplayInPresent: true,
            loop: false,
            muted: false,
          };
          addElement(el);
          onItemInserted?.();
        } else {
          const el: MediaSlideElement = {
            id: uid('el_aud'),
            name: saved.value.fileName,
            type: 'audio',
            groupId: null,
            x: Math.round((logicalSize.width - 480) / 2),
            y: Math.round(logicalSize.height - 210),
            width: 480,
            height: 112,
            rotationDeg: 0,
            opacity: 1,
            zIndex: 1,
            locked: false,
            hidden: false,
            animation: { ...DEFAULT_ELEMENT_ANIMATION },
            mediaAssetId: saved.value.assetId,
            mediaOrigin: 'slides-opfs',
            sourceProjectId: projectId,
            fileName: saved.value.fileName,
            autoplayInPresent: true,
            loop: true,
            muted: false,
          };
          addElement(el);
          onItemInserted?.();
        }
        return;
      }

      setError({
        code: 'INVALID_ELEMENT_DATA',
        message: '不支援此檔案類型，請選擇圖片（PNG/JPG/WebP）、影片（MP4/WebM）或音訊（MP3/WAV）。',
        recoverable: true,
      });
    } finally {
      setUploading(false);
    }
  };

  const drawerBody = (
    <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-3.5 space-y-4">
      {activeTab === 'templates' && (
        <>
          <div>
            <h3 className="text-xs font-semibold text-[#F4F5F7] mb-2">簡報色系主題</h3>
            <div className="grid grid-cols-3 gap-1.5">
              {SLIDE_THEME_LIST.map((t) => {
                const active = t.id === themeId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setThemeId(t.id as SlideThemeId)}
                    className={`rounded-xl p-2 border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/14 border-[#F4F5F7]'
                        : 'bg-[#0B0C10]/70 border-white/10 hover:border-white/24'
                    }`}
                  >
                    <div
                      className="h-5 rounded-md border border-white/15 mb-1.5 flex items-center justify-end gap-0.5 px-1"
                      style={{ background: t.bgGradientCss }}
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: t.accentPrimary }}
                      />
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: t.accentSecondary }}
                      />
                    </div>
                    <span className="block text-[11px] font-medium text-[#F4F5F7] truncate">
                      {t.nameZh}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-[#F4F5F7]">精選版型範本（6 套）</h3>
            {SLIDE_TEMPLATES.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-xl bg-[#0B0C10]/75 border border-white/10 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F4F5F7]">{tpl.nameZh}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] text-[#C5C9D4]">
                    {tpl.category}
                  </span>
                </div>
                <p className="text-[11px] text-[#A6ABB8] leading-relaxed">{tpl.summaryZh}</p>
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      applyTemplateToCurrentSlide(tpl.id, themeId);
                      onItemInserted?.();
                    }}
                    className="flex-1 min-h-[34px] rounded-lg glass-capsule text-[11px] font-medium text-[#F4F5F7] cursor-pointer"
                  >
                    套用至本頁
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      addSlideFromTemplate(tpl.id, themeId);
                      onItemInserted?.();
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-white/10 hover:bg-white/18 text-[11px] font-medium text-[#F4F5F7] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>新增頁</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {activeTab === 'text' && (
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold text-[#F4F5F7]">快速插入文字盒</h3>
          <button
            type="button"
            onClick={() =>
              insertTextPreset({
                name: '主標題',
                text: '輸入主標題內容',
                fontSize: 72,
                fontWeight: 700,
                fontIndex: 1,
              })
            }
            className="w-full text-left rounded-xl bg-[#0B0C10]/75 border border-white/12 hover:border-white/28 p-3.5 cursor-pointer transition-colors"
          >
            <span className="block text-lg font-bold text-[#F4F5F7]">新增主標題</span>
            <span className="block text-[11px] text-[#A6ABB8] mt-0.5">雜誌明體 · 72px</span>
          </button>

          <button
            type="button"
            onClick={() =>
              insertTextPreset({
                name: '章節副標題',
                text: '輸入副標題或小節名稱',
                fontSize: 42,
                fontWeight: 600,
                fontIndex: 0,
              })
            }
            className="w-full text-left rounded-xl bg-[#0B0C10]/75 border border-white/12 hover:border-white/28 p-3 cursor-pointer transition-colors"
          >
            <span className="block text-sm font-semibold text-[#F4F5F7]">新增副標題</span>
            <span className="block text-[11px] text-[#A6ABB8] mt-0.5">現代黑體 · 42px</span>
          </button>

          <button
            type="button"
            onClick={() =>
              insertTextPreset({
                name: '內文段落',
                text: '點擊兩下即可直接原地輸入繁體中文內文，支援注音輸入法防誤刪保護。',
                fontSize: 28,
                fontWeight: 400,
                fontIndex: 0,
              })
            }
            className="w-full text-left rounded-xl bg-[#0B0C10]/75 border border-white/12 hover:border-white/28 p-3 cursor-pointer transition-colors"
          >
            <span className="block text-xs font-medium text-[#C5C9D4]">新增內文段落</span>
            <span className="block text-[11px] text-[#A6ABB8] mt-0.5">現代黑體 · 28px</span>
          </button>

          <button
            type="button"
            onClick={() =>
              insertTextPreset({
                name: '重點項目清單',
                text: '第一項核心亮點\n第二項執行指標\n第三項預期成效',
                fontSize: 28,
                fontWeight: 400,
                fontIndex: 0,
                listStyle: 'bullet',
              })
            }
            className="w-full text-left rounded-xl bg-[#0B0C10]/75 border border-white/12 hover:border-white/28 p-3 cursor-pointer transition-colors"
          >
            <span className="block text-xs font-medium text-[#F4F5F7]">• 項目符號清單</span>
            <span className="block text-[11px] text-[#A6ABB8] mt-0.5">自動匯出 PPTX 原生清單</span>
          </button>

          <div className="pt-2">
            <h4 className="text-xs font-semibold text-[#F4F5F7] mb-2">
              全套字體風格（{SLIDE_FONTS.length} 種）
            </h4>
            <div className="grid grid-cols-2 gap-1.5">
              {SLIDE_FONTS.map((f, idx) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() =>
                    insertTextPreset({
                      name: f.label,
                      text: f.sample,
                      fontSize: 48,
                      fontWeight: f.fontWeight >= 600 ? 700 : 400,
                      fontIndex: idx,
                    })
                  }
                  className="rounded-lg bg-[#0B0C10]/75 border border-white/10 hover:border-white/28 px-2.5 py-2 text-left cursor-pointer transition-colors"
                >
                  <span
                    style={{ fontFamily: f.fontFamily }}
                    className="block text-xs text-[#F4F5F7] truncate"
                  >
                    {f.sample}
                  </span>
                  <span className="block text-[10px] text-[#A6ABB8] mt-0.5 truncate">
                    {f.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'shapes' && (
        <div className="space-y-3">
          <h3 className="text-xs font-semibold text-[#F4F5F7]">幾何與毛玻璃元件</h3>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { kind: 'glass-card', label: '毛玻璃卡片' },
                { kind: 'rounded-rect', label: '圓角矩形' },
                { kind: 'rect', label: '直角矩形' },
                { kind: 'circle', label: '圓形徽章' },
                { kind: 'line', label: '極簡分隔線' },
                { kind: 'arrow', label: '指引箭頭' },
              ] as const
            ).map((item) => (
              <button
                key={item.kind}
                type="button"
                onClick={() => insertShape(item.kind, item.label)}
                className="rounded-xl bg-[#0B0C10]/75 border border-white/12 hover:border-white/30 p-3 flex flex-col items-center gap-2 cursor-pointer transition-colors"
              >
                <div className="w-12 h-8 flex items-center justify-center">
                  {item.kind === 'glass-card' && (
                    <span className="w-11 h-7 rounded-lg bg-white/12 border border-white/30 backdrop-blur-md shadow-inner" />
                  )}
                  {item.kind === 'rounded-rect' && (
                    <span className="w-11 h-7 rounded-lg bg-white/20 border border-white/25" />
                  )}
                  {item.kind === 'rect' && (
                    <span className="w-11 h-7 bg-white/20 border border-white/25" />
                  )}
                  {item.kind === 'circle' && (
                    <span className="w-7 h-7 rounded-full bg-white/20 border border-white/25" />
                  )}
                  {item.kind === 'line' && <span className="w-11 h-0.5 rounded-full bg-[#D4A373]" />}
                  {item.kind === 'arrow' && (
                    <svg viewBox="0 0 44 20" className="w-11 h-5" aria-hidden="true">
                      <polygon points="0,7 30,7 30,2 44,10 30,18 30,13 0,13" fill="#D4A373" />
                    </svg>
                  )}
                </div>
                <span className="text-[11px] font-medium text-[#F4F5F7]">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'data' && (
        <div className="space-y-3">
          <h3 className="text-xs font-semibold text-[#F4F5F7]">原生數據圖表與表格</h3>
          <p className="text-[11px] text-[#A6ABB8] leading-relaxed">
            皆採純 SVG 渲染並於右側即時修改數值，匯出 PPTX 時自動轉為可編輯原生圖表與表格。
          </p>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => insertChart('bar')}
              className="w-full rounded-xl bg-[#0B0C10]/75 border border-white/12 hover:border-white/30 p-3 flex items-center gap-3 cursor-pointer"
            >
              <BarChart3 className="w-5 h-5 text-[#D4A373] shrink-0" aria-hidden="true" />
              <div className="text-left">
                <span className="block text-xs font-semibold text-[#F4F5F7]">柱狀圖</span>
                <span className="block text-[11px] text-[#A6ABB8]">比較各季度或分類數值</span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => insertChart('line')}
              className="w-full rounded-xl bg-[#0B0C10]/75 border border-white/12 hover:border-white/30 p-3 flex items-center gap-3 cursor-pointer"
            >
              <LineChart className="w-5 h-5 text-[#7B9683] shrink-0" aria-hidden="true" />
              <div className="text-left">
                <span className="block text-xs font-semibold text-[#F4F5F7]">折線趨勢圖</span>
                <span className="block text-[11px] text-[#A6ABB8]">呈現時間序列變化曲線</span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => insertChart('pie')}
              className="w-full rounded-xl bg-[#0B0C10]/75 border border-white/12 hover:border-white/30 p-3 flex items-center gap-3 cursor-pointer"
            >
              <PieChart className="w-5 h-5 text-[#9FB3C8] shrink-0" aria-hidden="true" />
              <div className="text-left">
                <span className="block text-xs font-semibold text-[#F4F5F7]">圓餅占比圖</span>
                <span className="block text-[11px] text-[#A6ABB8]">顯示百分比構成與圖例</span>
              </div>
            </button>
            <button
              type="button"
              onClick={insertTable}
              className="w-full rounded-xl bg-[#0B0C10]/75 border border-white/12 hover:border-white/30 p-3 flex items-center gap-3 cursor-pointer"
            >
              <Table2 className="w-5 h-5 text-[#F4F5F7] shrink-0" aria-hidden="true" />
              <div className="text-left">
                <span className="block text-xs font-semibold text-[#F4F5F7]">可編輯表格（3×3）</span>
                <span className="block text-[11px] text-[#A6ABB8]">雙擊儲存格編輯，支援增減行列</span>
              </div>
            </button>
          </div>
        </div>
      )}

      {activeTab === 'vault' && (
        <div className="space-y-3">
          {/* Direct Local Upload */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*,audio/*"
              onChange={(e) => void handleLocalFileUpload(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[42px] rounded-xl glass-capsule px-3 flex items-center justify-center gap-2 text-xs font-semibold text-[#F4F5F7] cursor-pointer disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>上傳本機圖片／影片／音訊</span>
            </button>
            <p className="text-[10px] text-[#A6ABB8] mt-1.5 text-center">
              也支援直接按 Ctrl/Cmd+V 貼上剪貼簿圖片
            </p>
          </div>

          {/* Studio Asset Vault Cross-Mode Tabs */}
          <div className="pt-1">
            <h3 className="text-xs font-semibold text-[#F4F5F7] mb-2">Studio 跨區素材庫</h3>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0B0C10] border border-white/10">
              {VAULT_SUBTABS.map((sub) => {
                const active = vaultCategory === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setVaultCategory(sub.id)}
                    className={`min-h-[32px] rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/16 text-[#F4F5F7]'
                        : 'text-[#A6ABB8] hover:text-[#F4F5F7]'
                    }`}
                  >
                    {sub.label}
                  </button>
                );
              })}
            </div>
          </div>

          {loadingVault ? (
            <div className="py-8 flex flex-col items-center gap-2 text-xs text-[#A6ABB8]">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>載入 Studio 素材庫…</span>
            </div>
          ) : vaultItems.length === 0 ? (
            <div className="rounded-xl bg-[#0B0C10]/65 border border-white/10 p-4 text-center space-y-1.5">
              <Sparkles className="w-5 h-5 text-[#A6ABB8] mx-auto" aria-hidden="true" />
              <p className="text-xs font-medium text-[#C5C9D4]">目前尚無此類素材</p>
              <p className="text-[11px] text-[#A6ABB8] leading-relaxed">
                {VAULT_SUBTABS.find((s) => s.id === vaultCategory)?.emptyHint}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {vaultItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleInsertVaultItem(item)}
                  className="group rounded-xl bg-[#0B0C10]/75 border border-white/12 hover:border-white/35 overflow-hidden text-left cursor-pointer transition-colors"
                >
                  <div
                    className={`aspect-square w-full flex items-center justify-center overflow-hidden ${
                      item.category === 'stickers' ? 'cutout-checkerboard' : 'bg-[#13151B]'
                    }`}
                  >
                    {item.thumbnailUrl ? (
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        className="w-full h-full object-contain p-1 group-hover:scale-105 transition-transform"
                      />
                    ) : item.category === 'videos' ? (
                      <Film className="w-6 h-6 text-[#9FB3C8]" aria-hidden="true" />
                    ) : item.category === 'audio' ? (
                      <Music className="w-6 h-6 text-[#D4A373]" aria-hidden="true" />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-[#A6ABB8]" aria-hidden="true" />
                    )}
                  </div>
                  <div className="px-2 py-1.5">
                    <span className="block text-[11px] text-[#F4F5F7] truncate">{item.title}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (embeddedInSheet) {
    return (
      <div className="flex flex-col h-full min-h-0">
        <div className="flex items-center gap-1 px-3 py-2 border-b border-white/10 overflow-x-auto scrollbar-none shrink-0">
          {RAIL_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                  active ? 'bg-white/18 text-[#F4F5F7]' : 'text-[#A6ABB8] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        {drawerBody}
      </div>
    );
  }

  return (
    <aside
      aria-label="範本與素材工具列"
      className="flex h-full shrink-0 border-r border-white/10 glass-chrome z-20"
    >
      {/* 64px Vertical Category Rail */}
      <div className="w-16 py-2.5 flex flex-col items-center gap-1.5 border-r border-white/10 shrink-0">
        {RAIL_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = !collapsed && activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (activeTab === tab.id && !collapsed) {
                  setCollapsed(true);
                } else {
                  setActiveTab(tab.id);
                  setCollapsed(false);
                }
              }}
              aria-pressed={active}
              className={`w-12 h-12 rounded-xl flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-white/16 text-[#F4F5F7] border border-white/24'
                  : 'text-[#A6ABB8] hover:text-[#F4F5F7] hover:bg-white/[0.06]'
              }`}
            >
              <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}

        <div className="mt-auto">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? '展開素材抽屜' : '收合素材抽屜'}
            className="w-10 h-10 rounded-xl glass-capsule flex items-center justify-center text-[#A6ABB8] hover:text-white cursor-pointer"
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Collapsible 260px Drawer */}
      {!collapsed && (
        <div className="w-[260px] flex flex-col min-h-0">
          <div className="h-11 px-3.5 border-b border-white/10 flex items-center justify-between shrink-0">
            <span className="text-xs font-semibold text-[#F4F5F7]">
              {RAIL_TABS.find((t) => t.id === activeTab)?.label}
            </span>
          </div>
          {drawerBody}
        </div>
      )}
    </aside>
  );
}
