import { create } from 'zustand';
import { temporal } from 'zundo';
import { getNextPipMask } from '../engine/pipRenderer';
import {
  createDefaultAdjustmentParams,
  sanitizeAdjustmentParams,
} from '../features/adjustment';
import { getStickerDefinition } from '../registries/stickers';
import { DEFAULT_ADJUSTMENTS } from '../storage/idbStorageAdapter';
import type {
  AspectRatioId,
  BackgroundMode,
  BackgroundState,
  BrushSettings,
  BrushStroke,
  CanvasDocumentState,
  ExtractedPalette,
  EyedropperTarget,
  FilterState,
  LayerKind,
  LayerRef,
  PhotoTransform,
  PipLayerState,
  PipMaskShape,
  SnapGuideState,
  StickerKind,
  StickerLayerState,
  TextLayerState,
  ToastNotice,
  ToneAdjustments,
  ToolId,
} from '../types/editor';
import type { CutoutLibraryItem, CutoutModalSession, CutoutQuota } from '../types/cutout';
import type { DraftMetadata } from '../types/storage';

export const DEFAULT_PALETTE: ExtractedPalette = {
  gradientStart: '#1D222C',
  gradientEnd: '#0E1015',
  ambientPrimary: '#3B4558',
  ambientSecondary: '#1B202A',
  swatches: ['#F4F5F7', '#111216', '#D4C5B3', '#7E90A6', '#B37A63', '#6C8478'],
};

export const STUDIO_CLASSIC_SWATCHES = [
  '#FFFFFF',
  '#111216',
  '#E6DFD3',
  '#D9B88F',
  '#C97B63',
  '#7D99AA',
  '#7B9683',
  '#D9C27E',
] as const;

export const DEFAULT_PHOTO_TRANSFORM: PhotoTransform = {
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  angle: 0,
  cornerRadius: 0,
  fitMode: 'contain',
};

export const INITIAL_DOCUMENT: CanvasDocumentState = {
  hasCanvas: false,
  photoSrc: null,
  photoWidth: 0,
  photoHeight: 0,
  photoName: null,
  ratioId: '9:16',
  photoTransform: { ...DEFAULT_PHOTO_TRANSFORM },
  background: {
    mode: 'smart-gradient',
    solidColor: '#14171F',
    gradientStart: DEFAULT_PALETTE.gradientStart,
    gradientEnd: DEFAULT_PALETTE.gradientEnd,
    gradientAngle: 165,
    blurAmount: 36,
  },
  filter: {
    filterId: 'original',
    intensity: 100,
  },
  adjustments: { ...DEFAULT_ADJUSTMENTS },
  textLayers: [],
  stickerLayers: [],
  pipLayers: [],
  brushStrokes: [],
  drawingVisible: true,
  layerOrder: [],
  palette: DEFAULT_PALETTE,
};

export interface EditorStoreState {
  doc: CanvasDocumentState;

  // Ephemeral UI states (excluded from Undo/Redo via Zundo partialize)
  activeTool: ToolId;
  selectedLayer: LayerRef | null;
  selectedTextId: string | null;
  editingTextId: string | null;
  mobileSheetOpen: boolean;
  desktopInspectorOpen: boolean;
  exportModalOpen: boolean;
  draftsModalOpen: boolean;
  debugDrawerOpen: boolean;
  adjustmentChromeHidden: boolean;
  eyedropperTarget: EyedropperTarget | null;
  brushSettings: BrushSettings;
  filterSubTab: 'presets' | 'adjust';
  comparingOriginal: boolean;
  viewportZoom: number;
  viewportPan: { x: number; y: number };
  snapGuides: SnapGuideState;
  draggingLayerOnMobile: boolean;
  hoveringMobileTrash: boolean;
  toast: ToastNotice | null;

  // Phase 3 AI Cutout ephemeral state (excluded from Undo/Redo)
  cutoutQuota: CutoutQuota | null;
  cutoutLibrary: CutoutLibraryItem[];
  cutoutModalSession: CutoutModalSession | null;

  // Draft platform metadata (excluded from Undo/Redo)
  activeDraftId: string | null;
  activeDraftTitle: string;
  draftsList: DraftMetadata[];
  autoSaveStatus: 'idle' | 'saving' | 'saved';

  // Document actions (recorded in history)
  importPhoto: (payload: {
    src: string;
    width: number;
    height: number;
    name: string;
    palette: ExtractedPalette;
    preserveLayout: boolean;
  }) => void;
  startBlankCanvas: () => void;
  removePhotoKeepCanvas: () => void;
  setRatio: (ratioId: AspectRatioId) => void;
  updatePhotoTransform: (patch: Partial<PhotoTransform>) => void;
  resetPhotoTransform: (fitMode?: 'contain' | 'cover') => void;
  setBackground: (patch: Partial<BackgroundState>) => void;
  setBackgroundMode: (mode: BackgroundMode) => void;
  setFilter: (patch: Partial<FilterState>) => void;
  setAdjustments: (patch: Partial<ToneAdjustments>) => void;
  commitAdjustments: (params: ToneAdjustments) => void;
  resetAdjustments: () => void;

  // Text layer actions
  addTextLayer: (initialText?: string) => string;
  updateTextLayer: (id: string, patch: Partial<TextLayerState>) => void;
  deleteTextLayer: (id: string) => void;
  duplicateTextLayer: (id: string) => string | null;
  centerTextLayer: (id: string) => void;

  // Sticker layer actions
  addStickerLayer: (kind: StickerKind) => string;
  updateStickerLayer: (id: string, patch: Partial<StickerLayerState>) => void;
  deleteStickerLayer: (id: string) => void;
  duplicateStickerLayer: (id: string) => string | null;
  centerStickerLayer: (id: string) => void;

  // PiP foreground photo & AI cutout actions
  addPipLayer: (payload: { src: string; width: number; height: number }) => string;
  addCutoutLayer: (payload: { src: string; width: number; height: number }) => string;
  replacePipWithCutout: (id: string, payload: { src: string; width: number; height: number }) => void;
  updatePipLayer: (id: string, patch: Partial<PipLayerState>) => void;
  cyclePipMask: (id: string) => PipMaskShape | null;
  deletePipLayer: (id: string) => void;
  duplicatePipLayer: (id: string) => string | null;
  centerPipLayer: (id: string) => void;

  // Brush drawing actions
  addBrushStroke: (stroke: Omit<BrushStroke, 'id'>) => string;
  undoLastStroke: () => void;
  clearBrushStrokes: () => void;
  setDrawingVisible: (visible: boolean) => void;

  // Unified layer management actions
  moveLayerOrder: (id: string, kind: LayerKind, direction: 'up' | 'down') => void;
  toggleLayerVisibility: (id: string, kind: LayerKind) => void;
  toggleLayerLock: (id: string, kind: LayerKind) => void;
  deleteLayerByRef: (ref: LayerRef) => void;

  // Eyedropper apply
  applyPickedColor: (hex: string) => void;

  // Draft lifecycle actions
  loadDraftDocument: (draftId: string, title: string, doc: CanvasDocumentState) => void;
  createNewEmptyStudio: () => void;
  setActiveDraftMeta: (id: string | null, title: string) => void;
  setDraftsList: (list: DraftMetadata[]) => void;
  setAutoSaveStatus: (status: 'idle' | 'saving' | 'saved') => void;

  // UI actions
  setActiveTool: (tool: ToolId, openSheetOnMobile?: boolean) => void;
  setSelectedLayer: (ref: LayerRef | null) => void;
  setSelectedTextId: (id: string | null) => void;
  setEditingTextId: (id: string | null) => void;
  setMobileSheetOpen: (open: boolean) => void;
  setDesktopInspectorOpen: (open: boolean) => void;
  setExportModalOpen: (open: boolean) => void;
  setDraftsModalOpen: (open: boolean) => void;
  setDebugDrawerOpen: (open: boolean) => void;
  setAdjustmentChromeHidden: (hidden: boolean) => void;
  setEyedropperTarget: (target: EyedropperTarget | null) => void;
  setBrushSettings: (patch: Partial<BrushSettings>) => void;
  setFilterSubTab: (tab: 'presets' | 'adjust') => void;
  setComparingOriginal: (comparing: boolean) => void;
  setViewportZoom: (zoom: number) => void;
  setViewportPan: (pan: { x: number; y: number }) => void;
  resetViewport: () => void;
  setSnapGuides: (guides: SnapGuideState) => void;
  setMobileTrashState: (dragging: boolean, hovering: boolean) => void;
  showToast: (message: string, tone?: ToastNotice['tone']) => void;
  clearToast: () => void;
  setCutoutQuota: (quota: CutoutQuota | null) => void;
  setCutoutLibrary: (items: CutoutLibraryItem[]) => void;
  openCutoutModal: (sourceBlob: Blob, replacePipId?: string | null) => void;
  closeCutoutModal: () => void;
}

let toastSeq = 1;
let entitySeq = 1;

function nextId(prefix: string): string {
  entitySeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${entitySeq}`;
}

export function createDraftId(): string {
  return nextId('draft');
}

export const useEditorStore = create<EditorStoreState>()(
  temporal(
    (set, get) => ({
      doc: INITIAL_DOCUMENT,

      activeTool: 'photo',
      selectedLayer: null,
      selectedTextId: null,
      editingTextId: null,
      mobileSheetOpen: false,
      desktopInspectorOpen: true,
      exportModalOpen: false,
      draftsModalOpen: false,
      debugDrawerOpen: false,
      adjustmentChromeHidden: false,
      eyedropperTarget: null,
      brushSettings: {
        mode: 'marker',
        color: '#FFFFFF',
        size: 16,
      },
      filterSubTab: 'presets',
      comparingOriginal: false,
      viewportZoom: 1,
      viewportPan: { x: 0, y: 0 },
      snapGuides: {
        verticalCenter: false,
        horizontalCenter: false,
        safeBoundsWarning: false,
        snappedAngle: null,
      },
      draggingLayerOnMobile: false,
      hoveringMobileTrash: false,
      toast: null,

      cutoutQuota: null,
      cutoutLibrary: [],
      cutoutModalSession: null,

      activeDraftId: null,
      activeDraftTitle: '未命名作品',
      draftsList: [],
      autoSaveStatus: 'idle',

      importPhoto: ({ src, width, height, name, palette, preserveLayout }) => {
        set((state) => {
          const prev = state.doc;
          const nextRatio = preserveLayout ? prev.ratioId : '9:16';
          const matchesNineSixteen =
            nextRatio === '9:16' && Math.abs(width / height - 9 / 16) < 0.03;

          const nextBackground: BackgroundState =
            preserveLayout && prev.background.mode !== 'smart-gradient'
              ? prev.background
              : {
                  ...prev.background,
                  mode: 'smart-gradient',
                  gradientStart: palette.gradientStart,
                  gradientEnd: palette.gradientEnd,
                };

          const cleanTitle = name.replace(/\.[^/.]+$/, '').slice(0, 28) || '未命名作品';
          const nextDraftId = state.activeDraftId ?? createDraftId();

          return {
            doc: {
              ...prev,
              hasCanvas: true,
              photoSrc: src,
              photoWidth: width,
              photoHeight: height,
              photoName: name,
              ratioId: nextRatio,
              photoTransform: {
                ...DEFAULT_PHOTO_TRANSFORM,
                cornerRadius: 0,
                fitMode: matchesNineSixteen ? 'cover' : 'contain',
              },
              background: nextBackground,
              adjustments: createDefaultAdjustmentParams(),
              palette,
            },
            activeDraftId: nextDraftId,
            activeDraftTitle: preserveLayout ? state.activeDraftTitle : cleanTitle,
            selectedLayer: preserveLayout ? state.selectedLayer : null,
            selectedTextId: preserveLayout ? state.selectedTextId : null,
            editingTextId: null,
            eyedropperTarget: null,
            viewportZoom: 1,
            viewportPan: { x: 0, y: 0 },
          };
        });
      },

      startBlankCanvas: () => {
        set((state) => ({
          doc: {
            ...INITIAL_DOCUMENT,
            hasCanvas: true,
            ratioId: state.doc.ratioId || '9:16',
            background: {
              ...INITIAL_DOCUMENT.background,
              mode: 'smart-gradient',
              gradientStart: '#232938',
              gradientEnd: '#0E1016',
              gradientAngle: 155,
            },
          },
          activeDraftId: createDraftId(),
          activeDraftTitle: '空白創作草稿',
          activeTool: 'text',
          selectedLayer: null,
          selectedTextId: null,
          editingTextId: null,
          viewportZoom: 1,
          viewportPan: { x: 0, y: 0 },
        }));
      },

      removePhotoKeepCanvas: () => {
        set((state) => ({
          doc: {
            ...state.doc,
            photoSrc: null,
            photoWidth: 0,
            photoHeight: 0,
            photoName: null,
            adjustments: createDefaultAdjustmentParams(),
            background:
              state.doc.background.mode === 'blur'
                ? { ...state.doc.background, mode: 'smart-gradient' }
                : state.doc.background,
          },
        }));
      },

      setRatio: (ratioId) => {
        set((state) => {
          const prev = state.doc;
          const clampPos = (v: number) => Math.min(0.92, Math.max(0.08, v));
          const isOriginal = ratioId === 'original';

          return {
            doc: {
              ...prev,
              ratioId,
              photoTransform: {
                ...prev.photoTransform,
                offsetX: 0,
                offsetY: 0,
                scale: 1,
                fitMode: isOriginal
                  ? 'cover'
                  : prev.photoTransform.fitMode === 'custom'
                    ? 'contain'
                    : prev.photoTransform.fitMode,
                cornerRadius: isOriginal ? 0 : prev.photoTransform.cornerRadius,
              },
              textLayers: prev.textLayers.map((l) => ({ ...l, x: clampPos(l.x), y: clampPos(l.y) })),
              stickerLayers: prev.stickerLayers.map((l) => ({ ...l, x: clampPos(l.x), y: clampPos(l.y) })),
              pipLayers: prev.pipLayers.map((l) => ({ ...l, x: clampPos(l.x), y: clampPos(l.y) })),
            },
          };
        });
      },

      updatePhotoTransform: (patch) => {
        set((state) => ({
          doc: {
            ...state.doc,
            photoTransform: {
              ...state.doc.photoTransform,
              ...patch,
            },
          },
        }));
      },

      resetPhotoTransform: (fitMode = 'contain') => {
        set((state) => ({
          doc: {
            ...state.doc,
            photoTransform: {
              ...DEFAULT_PHOTO_TRANSFORM,
              fitMode,
              cornerRadius: 0,
            },
          },
        }));
      },

      setBackground: (patch) => {
        set((state) => ({
          doc: {
            ...state.doc,
            background: {
              ...state.doc.background,
              ...patch,
            },
          },
        }));
      },

      setBackgroundMode: (mode) => {
        set((state) => {
          const prevBg = state.doc.background;
          const nextBg: BackgroundState = {
            ...prevBg,
            mode,
            ...(mode === 'smart-gradient'
              ? {
                  gradientStart: state.doc.palette.gradientStart,
                  gradientEnd: state.doc.palette.gradientEnd,
                }
              : {}),
          };
          return {
            doc: {
              ...state.doc,
              background: nextBg,
            },
          };
        });
      },

      setFilter: (patch) => {
        set((state) => ({
          doc: {
            ...state.doc,
            filter: {
              ...state.doc.filter,
              ...patch,
            },
          },
        }));
      },

      setAdjustments: (patch) => {
        set((state) => ({
          doc: {
            ...state.doc,
            adjustments: sanitizeAdjustmentParams({
              ...state.doc.adjustments,
              ...patch,
            }),
          },
        }));
      },

      commitAdjustments: (params) => {
        set((state) => ({
          doc: {
            ...state.doc,
            adjustments: sanitizeAdjustmentParams(params),
          },
        }));
      },

      resetAdjustments: () => {
        set((state) => ({
          doc: {
            ...state.doc,
            adjustments: createDefaultAdjustmentParams(),
          },
        }));
      },

      addTextLayer: (initialText = '輸入文字') => {
        const id = nextId('txt');
        const existingCount = get().doc.textLayers.length;
        const offsetStep = (existingCount % 4) * 0.04;
        const newLayer: TextLayerState = {
          id,
          text: initialText,
          x: 0.5,
          y: Math.min(0.8, 0.5 + offsetStep),
          scale: 1,
          angle: 0,
          fontId: 'sans',
          fontSize: 64,
          color: '#FFFFFF',
          styleVariant: 'plain',
          align: 'center',
          letterSpacing: 0,
          lineHeight: 1.25,
          opacity: 1,
          visible: true,
          locked: false,
        };

        set((state) => ({
          doc: {
            ...state.doc,
            textLayers: [...state.doc.textLayers, newLayer],
            layerOrder: [...state.doc.layerOrder, { id, kind: 'text' }],
          },
          activeTool: 'text',
          selectedLayer: { id, kind: 'text' },
          selectedTextId: id,
          editingTextId: id,
        }));

        return id;
      },

      updateTextLayer: (id, patch) => {
        set((state) => ({
          doc: {
            ...state.doc,
            textLayers: state.doc.textLayers.map((layer) =>
              layer.id === id ? { ...layer, ...patch } : layer,
            ),
          },
        }));
      },

      deleteTextLayer: (id) => {
        set((state) => ({
          doc: {
            ...state.doc,
            textLayers: state.doc.textLayers.filter((layer) => layer.id !== id),
            layerOrder: state.doc.layerOrder.filter(
              (ref) => !(ref.kind === 'text' && ref.id === id),
            ),
          },
          selectedLayer:
            state.selectedLayer?.kind === 'text' && state.selectedLayer.id === id
              ? null
              : state.selectedLayer,
          selectedTextId: state.selectedTextId === id ? null : state.selectedTextId,
          editingTextId: state.editingTextId === id ? null : state.editingTextId,
        }));
      },

      duplicateTextLayer: (id) => {
        const source = get().doc.textLayers.find((layer) => layer.id === id);
        if (!source) return null;
        const copyId = nextId('txt');
        const copy: TextLayerState = {
          ...source,
          id: copyId,
          x: Math.min(0.88, source.x + 0.04),
          y: Math.min(0.88, source.y + 0.04),
          locked: false,
        };
        set((state) => ({
          doc: {
            ...state.doc,
            textLayers: [...state.doc.textLayers, copy],
            layerOrder: [...state.doc.layerOrder, { id: copyId, kind: 'text' }],
          },
          selectedLayer: { id: copyId, kind: 'text' },
          selectedTextId: copyId,
        }));
        return copyId;
      },

      centerTextLayer: (id) => {
        set((state) => ({
          doc: {
            ...state.doc,
            textLayers: state.doc.textLayers.map((layer) =>
              layer.id === id ? { ...layer, x: 0.5, y: 0.5, angle: 0 } : layer,
            ),
          },
        }));
      },

      addStickerLayer: (kind) => {
        const def = getStickerDefinition(kind);
        const id = nextId('stk');
        const existingCount = get().doc.stickerLayers.length;
        const offsetStep = (existingCount % 4) * 0.035;
        const accent = get().doc.palette.ambientPrimary || def.defaults.accentColor;

        const newSticker: StickerLayerState = {
          id,
          ...def.defaults,
          accentColor: accent,
          x: 0.5,
          y: Math.min(0.82, 0.48 + offsetStep),
          scale: 1,
          angle: 0,
          visible: true,
          locked: false,
        };

        set((state) => ({
          doc: {
            ...state.doc,
            stickerLayers: [...state.doc.stickerLayers, newSticker],
            layerOrder: [...state.doc.layerOrder, { id, kind: 'sticker' }],
          },
          activeTool: 'widget',
          selectedLayer: { id, kind: 'sticker' },
          selectedTextId: null,
        }));

        return id;
      },

      updateStickerLayer: (id, patch) => {
        set((state) => ({
          doc: {
            ...state.doc,
            stickerLayers: state.doc.stickerLayers.map((layer) =>
              layer.id === id ? { ...layer, ...patch } : layer,
            ),
          },
        }));
      },

      deleteStickerLayer: (id) => {
        set((state) => ({
          doc: {
            ...state.doc,
            stickerLayers: state.doc.stickerLayers.filter((layer) => layer.id !== id),
            layerOrder: state.doc.layerOrder.filter(
              (ref) => !(ref.kind === 'sticker' && ref.id === id),
            ),
          },
          selectedLayer:
            state.selectedLayer?.kind === 'sticker' && state.selectedLayer.id === id
              ? null
              : state.selectedLayer,
        }));
      },

      duplicateStickerLayer: (id) => {
        const source = get().doc.stickerLayers.find((layer) => layer.id === id);
        if (!source) return null;
        const copyId = nextId('stk');
        const copy: StickerLayerState = {
          ...source,
          id: copyId,
          x: Math.min(0.88, source.x + 0.04),
          y: Math.min(0.88, source.y + 0.04),
          locked: false,
        };
        set((state) => ({
          doc: {
            ...state.doc,
            stickerLayers: [...state.doc.stickerLayers, copy],
            layerOrder: [...state.doc.layerOrder, { id: copyId, kind: 'sticker' }],
          },
          selectedLayer: { id: copyId, kind: 'sticker' },
          selectedTextId: null,
        }));
        return copyId;
      },

      centerStickerLayer: (id) => {
        set((state) => ({
          doc: {
            ...state.doc,
            stickerLayers: state.doc.stickerLayers.map((layer) =>
              layer.id === id ? { ...layer, x: 0.5, y: 0.5, angle: 0 } : layer,
            ),
          },
        }));
      },

      addPipLayer: ({ src, width, height }) => {
        const id = nextId('pip');
        const existingCount = get().doc.pipLayers.length;
        const offsetStep = (existingCount % 4) * 0.04;
        const newPip: PipLayerState = {
          id,
          src,
          width,
          height,
          x: 0.5,
          y: Math.min(0.8, 0.5 + offsetStep),
          scale: 1,
          angle: 0,
          mask: 'rounded',
          shadow: true,
          border: true,
          caption: 'CA Moment',
          visible: true,
          locked: false,
        };

        set((state) => ({
          doc: {
            ...state.doc,
            pipLayers: [...state.doc.pipLayers, newPip],
            layerOrder: [...state.doc.layerOrder, { id, kind: 'pip' }],
          },
          activeTool: 'pip',
          desktopInspectorOpen: true,
          selectedLayer: { id, kind: 'pip' },
          selectedTextId: null,
        }));

        return id;
      },

      addCutoutLayer: ({ src, width, height }) => {
        const id = nextId('pip');
        const existingCount = get().doc.pipLayers.length;
        const offsetStep = (existingCount % 4) * 0.035;
        const newCutout: PipLayerState = {
          id,
          src,
          width,
          height,
          x: 0.5,
          y: Math.min(0.8, 0.5 + offsetStep),
          scale: 1,
          angle: 0,
          mask: 'cutout',
          shadow: true,
          border: false,
          caption: '',
          visible: true,
          locked: false,
        };

        set((state) => ({
          doc: {
            ...state.doc,
            pipLayers: [...state.doc.pipLayers, newCutout],
            layerOrder: [...state.doc.layerOrder, { id, kind: 'pip' }],
          },
          activeTool: 'pip',
          selectedLayer: { id, kind: 'pip' },
          selectedTextId: null,
        }));

        return id;
      },

      replacePipWithCutout: (id, { src, width, height }) => {
        set((state) => ({
          doc: {
            ...state.doc,
            pipLayers: state.doc.pipLayers.map((layer) =>
              layer.id === id
                ? {
                    ...layer,
                    src,
                    width,
                    height,
                    mask: 'cutout',
                    border: false,
                  }
                : layer,
            ),
          },
          activeTool: 'pip',
          selectedLayer: { id, kind: 'pip' },
        }));
      },

      updatePipLayer: (id, patch) => {
        set((state) => ({
          doc: {
            ...state.doc,
            pipLayers: state.doc.pipLayers.map((layer) =>
              layer.id === id ? { ...layer, ...patch } : layer,
            ),
          },
        }));
      },

      cyclePipMask: (id) => {
        const current = get().doc.pipLayers.find((layer) => layer.id === id);
        if (!current) return null;
        const nextMask = getNextPipMask(current.mask);
        set((state) => ({
          doc: {
            ...state.doc,
            pipLayers: state.doc.pipLayers.map((layer) =>
              layer.id === id ? { ...layer, mask: nextMask } : layer,
            ),
          },
        }));
        return nextMask;
      },

      deletePipLayer: (id) => {
        set((state) => ({
          doc: {
            ...state.doc,
            pipLayers: state.doc.pipLayers.filter((layer) => layer.id !== id),
            layerOrder: state.doc.layerOrder.filter(
              (ref) => !(ref.kind === 'pip' && ref.id === id),
            ),
          },
          selectedLayer:
            state.selectedLayer?.kind === 'pip' && state.selectedLayer.id === id
              ? null
              : state.selectedLayer,
        }));
      },

      duplicatePipLayer: (id) => {
        const source = get().doc.pipLayers.find((layer) => layer.id === id);
        if (!source) return null;
        const copyId = nextId('pip');
        const copy: PipLayerState = {
          ...source,
          id: copyId,
          x: Math.min(0.88, source.x + 0.04),
          y: Math.min(0.88, source.y + 0.04),
          locked: false,
        };
        set((state) => ({
          doc: {
            ...state.doc,
            pipLayers: [...state.doc.pipLayers, copy],
            layerOrder: [...state.doc.layerOrder, { id: copyId, kind: 'pip' }],
          },
          selectedLayer: { id: copyId, kind: 'pip' },
          selectedTextId: null,
        }));
        return copyId;
      },

      centerPipLayer: (id) => {
        set((state) => ({
          doc: {
            ...state.doc,
            pipLayers: state.doc.pipLayers.map((layer) =>
              layer.id === id ? { ...layer, x: 0.5, y: 0.5, angle: 0 } : layer,
            ),
          },
        }));
      },

      addBrushStroke: (stroke) => {
        const id = nextId('str');
        const full: BrushStroke = { id, ...stroke };
        set((state) => ({
          doc: {
            ...state.doc,
            drawingVisible: true,
            brushStrokes: [...state.doc.brushStrokes, full],
          },
        }));
        return id;
      },

      undoLastStroke: () => {
        set((state) => ({
          doc: {
            ...state.doc,
            brushStrokes: state.doc.brushStrokes.slice(0, -1),
          },
        }));
      },

      clearBrushStrokes: () => {
        set((state) => ({
          doc: {
            ...state.doc,
            brushStrokes: [],
          },
        }));
      },

      setDrawingVisible: (visible) => {
        set((state) => ({
          doc: {
            ...state.doc,
            drawingVisible: visible,
          },
        }));
      },

      moveLayerOrder: (id, kind, direction) => {
        set((state) => {
          const order = [...state.doc.layerOrder];
          const idx = order.findIndex((ref) => ref.id === id && ref.kind === kind);
          if (idx === -1) return state;
          const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
          if (targetIdx < 0 || targetIdx >= order.length) return state;
          const [moved] = order.splice(idx, 1);
          order.splice(targetIdx, 0, moved);
          return {
            doc: {
              ...state.doc,
              layerOrder: order,
            },
          };
        });
      },

      toggleLayerVisibility: (id, kind) => {
        set((state) => {
          if (kind === 'text') {
            return {
              doc: {
                ...state.doc,
                textLayers: state.doc.textLayers.map((l) =>
                  l.id === id ? { ...l, visible: !l.visible } : l,
                ),
              },
            };
          }
          if (kind === 'sticker') {
            return {
              doc: {
                ...state.doc,
                stickerLayers: state.doc.stickerLayers.map((l) =>
                  l.id === id ? { ...l, visible: !l.visible } : l,
                ),
              },
            };
          }
          return {
            doc: {
              ...state.doc,
              pipLayers: state.doc.pipLayers.map((l) =>
                l.id === id ? { ...l, visible: !l.visible } : l,
              ),
            },
          };
        });
      },

      toggleLayerLock: (id, kind) => {
        set((state) => {
          if (kind === 'text') {
            return {
              doc: {
                ...state.doc,
                textLayers: state.doc.textLayers.map((l) =>
                  l.id === id ? { ...l, locked: !l.locked } : l,
                ),
              },
            };
          }
          if (kind === 'sticker') {
            return {
              doc: {
                ...state.doc,
                stickerLayers: state.doc.stickerLayers.map((l) =>
                  l.id === id ? { ...l, locked: !l.locked } : l,
                ),
              },
            };
          }
          return {
            doc: {
              ...state.doc,
              pipLayers: state.doc.pipLayers.map((l) =>
                l.id === id ? { ...l, locked: !l.locked } : l,
              ),
            },
          };
        });
      },

      deleteLayerByRef: (ref) => {
        if (ref.kind === 'text') {
          get().deleteTextLayer(ref.id);
        } else if (ref.kind === 'sticker') {
          get().deleteStickerLayer(ref.id);
        } else {
          get().deletePipLayer(ref.id);
        }
      },

      applyPickedColor: (hex) => {
        const { eyedropperTarget, selectedTextId } = get();
        if (!eyedropperTarget) return;

        if (eyedropperTarget === 'text-color' && selectedTextId) {
          get().updateTextLayer(selectedTextId, { color: hex });
        } else if (eyedropperTarget === 'background-solid') {
          get().setBackground({ mode: 'solid', solidColor: hex });
        } else if (eyedropperTarget === 'gradient-start') {
          get().setBackground({ mode: 'custom-gradient', gradientStart: hex });
        } else if (eyedropperTarget === 'gradient-end') {
          get().setBackground({ mode: 'custom-gradient', gradientEnd: hex });
        } else if (eyedropperTarget === 'draw-color') {
          set((state) => ({
            brushSettings: { ...state.brushSettings, color: hex },
          }));
        }

        set({ eyedropperTarget: null });
      },

      loadDraftDocument: (draftId, title, doc) => {
        set({
          doc,
          activeDraftId: draftId,
          activeDraftTitle: title,
          selectedLayer: null,
          selectedTextId: null,
          editingTextId: null,
          draftsModalOpen: false,
          eyedropperTarget: null,
          viewportZoom: 1,
          viewportPan: { x: 0, y: 0 },
          autoSaveStatus: 'saved',
        });
        useEditorStore.temporal.getState().clear();
      },

      createNewEmptyStudio: () => {
        set({
          doc: { ...INITIAL_DOCUMENT },
          activeDraftId: null,
          activeDraftTitle: '未命名作品',
          activeTool: 'photo',
          selectedLayer: null,
          selectedTextId: null,
          editingTextId: null,
          draftsModalOpen: false,
          eyedropperTarget: null,
          viewportZoom: 1,
          viewportPan: { x: 0, y: 0 },
          autoSaveStatus: 'idle',
        });
        useEditorStore.temporal.getState().clear();
      },

      setActiveDraftMeta: (id, title) => set({ activeDraftId: id, activeDraftTitle: title }),

      setDraftsList: (list) => set({ draftsList: list }),

      setAutoSaveStatus: (status) => set({ autoSaveStatus: status }),

      setActiveTool: (tool, openSheetOnMobile = true) => {
        set({
          activeTool: tool,
          mobileSheetOpen: openSheetOnMobile,
          desktopInspectorOpen: true,
          eyedropperTarget: null,
        });
      },

      setSelectedLayer: (ref) =>
        set({
          selectedLayer: ref,
          selectedTextId: ref?.kind === 'text' ? ref.id : null,
        }),

      setSelectedTextId: (id) =>
        set({
          selectedTextId: id,
          selectedLayer: id ? { id, kind: 'text' } : null,
        }),

      setEditingTextId: (id) => set({ editingTextId: id }),

      setMobileSheetOpen: (open) => set({ mobileSheetOpen: open }),

      setDesktopInspectorOpen: (open) =>
        set((state) => ({
          desktopInspectorOpen: open,
          activeTool: !open && state.activeTool === 'draw' ? 'photo' : state.activeTool,
        })),

      setExportModalOpen: (open) => set({ exportModalOpen: open, eyedropperTarget: null }),

      setDraftsModalOpen: (open) => set({ draftsModalOpen: open, eyedropperTarget: null }),

      setDebugDrawerOpen: (open) => set({ debugDrawerOpen: open }),

      setAdjustmentChromeHidden: (hidden) =>
        set({
          adjustmentChromeHidden: hidden,
          eyedropperTarget: hidden ? null : get().eyedropperTarget,
        }),

      setEyedropperTarget: (target) => set({ eyedropperTarget: target }),

      setBrushSettings: (patch) =>
        set((state) => ({
          brushSettings: { ...state.brushSettings, ...patch },
        })),

      setFilterSubTab: (tab) => set({ filterSubTab: tab }),

      setComparingOriginal: (comparing) => set({ comparingOriginal: comparing }),

      setViewportZoom: (zoom) =>
        set({ viewportZoom: Math.min(3, Math.max(0.5, Number(zoom.toFixed(2)))) }),

      setViewportPan: (pan) => set({ viewportPan: pan }),

      resetViewport: () => set({ viewportZoom: 1, viewportPan: { x: 0, y: 0 } }),

      setSnapGuides: (guides) => set({ snapGuides: guides }),

      setMobileTrashState: (dragging, hovering) =>
        set({ draggingLayerOnMobile: dragging, hoveringMobileTrash: hovering }),

      showToast: (message, tone = 'neutral') => {
        toastSeq += 1;
        set({ toast: { id: toastSeq, message, tone } });
      },

      clearToast: () => set({ toast: null }),

      setCutoutQuota: (quota) => set({ cutoutQuota: quota }),

      setCutoutLibrary: (items) => set({ cutoutLibrary: items }),

      openCutoutModal: (sourceBlob, replacePipId = null) =>
        set({
          cutoutModalSession: { sourceBlob, replacePipId },
          eyedropperTarget: null,
        }),

      closeCutoutModal: () => set({ cutoutModalSession: null }),
    }),
    {
      limit: 40,
      partialize: (state) => ({ doc: state.doc }),
      equality: (past, current) => past.doc === current.doc,
    },
  ),
);
