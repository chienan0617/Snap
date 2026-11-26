import { create } from 'zustand';
import { temporal } from 'zundo';
import type {
  AspectRatioId,
  BackgroundMode,
  BackgroundState,
  CanvasDocumentState,
  ExtractedPalette,
  EyedropperTarget,
  FilterState,
  Phase2FeatureKey,
  PhotoTransform,
  SnapGuideState,
  TextLayerState,
  ToastNotice,
  ToolId,
} from '../types/editor';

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
  cornerRadius: 24,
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
  textLayers: [],
  palette: DEFAULT_PALETTE,
};

export interface EditorStoreState {
  doc: CanvasDocumentState;

  // Ephemeral UI states (excluded from Undo/Redo via Zundo partialize)
  activeTool: ToolId;
  selectedTextId: string | null;
  editingTextId: string | null;
  mobileSheetOpen: boolean;
  exportModalOpen: boolean;
  phase2Feature: Phase2FeatureKey | null;
  eyedropperTarget: EyedropperTarget | null;
  viewportZoom: number;
  viewportPan: { x: number; y: number };
  snapGuides: SnapGuideState;
  draggingTextOnMobile: boolean;
  hoveringMobileTrash: boolean;
  toast: ToastNotice | null;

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
  addTextLayer: (initialText?: string) => string;
  updateTextLayer: (id: string, patch: Partial<TextLayerState>) => void;
  deleteTextLayer: (id: string) => void;
  duplicateTextLayer: (id: string) => string | null;
  centerTextLayer: (id: string) => void;
  applyPickedColor: (hex: string) => void;

  // UI actions
  setActiveTool: (tool: ToolId, openSheetOnMobile?: boolean) => void;
  setSelectedTextId: (id: string | null) => void;
  setEditingTextId: (id: string | null) => void;
  setMobileSheetOpen: (open: boolean) => void;
  setExportModalOpen: (open: boolean) => void;
  setPhase2Feature: (feature: Phase2FeatureKey | null) => void;
  setEyedropperTarget: (target: EyedropperTarget | null) => void;
  setViewportZoom: (zoom: number) => void;
  setViewportPan: (pan: { x: number; y: number }) => void;
  resetViewport: () => void;
  setSnapGuides: (guides: SnapGuideState) => void;
  setMobileTrashState: (dragging: boolean, hovering: boolean) => void;
  showToast: (message: string, tone?: ToastNotice['tone']) => void;
  clearToast: () => void;
}

let toastSeq = 1;
let textSeq = 1;

function createTextId(): string {
  textSeq += 1;
  return `txt_${Date.now().toString(36)}_${textSeq}`;
}

export const useEditorStore = create<EditorStoreState>()(
  temporal(
    (set, get) => ({
      doc: INITIAL_DOCUMENT,

      activeTool: 'photo',
      selectedTextId: null,
      editingTextId: null,
      mobileSheetOpen: false,
      exportModalOpen: false,
      phase2Feature: null,
      eyedropperTarget: null,
      viewportZoom: 1,
      viewportPan: { x: 0, y: 0 },
      snapGuides: {
        verticalCenter: false,
        horizontalCenter: false,
        safeBoundsWarning: false,
        snappedAngle: null,
      },
      draggingTextOnMobile: false,
      hoveringMobileTrash: false,
      toast: null,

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
                cornerRadius: matchesNineSixteen || nextRatio === 'original' ? 0 : 24,
                fitMode: matchesNineSixteen ? 'cover' : 'contain',
              },
              background: nextBackground,
              palette,
            },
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
          activeTool: 'text',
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
          const clampedTextLayers = prev.textLayers.map((layer) => ({
            ...layer,
            x: Math.min(0.92, Math.max(0.08, layer.x)),
            y: Math.min(0.92, Math.max(0.08, layer.y)),
          }));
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
                fitMode: isOriginal ? 'cover' : prev.photoTransform.fitMode === 'custom' ? 'contain' : prev.photoTransform.fitMode,
                cornerRadius: isOriginal ? 0 : prev.photoTransform.cornerRadius,
              },
              textLayers: clampedTextLayers,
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
              cornerRadius: fitMode === 'cover' ? 0 : 24,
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

      addTextLayer: (initialText = '輸入文字') => {
        const id = createTextId();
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
        };

        set((state) => ({
          doc: {
            ...state.doc,
            textLayers: [...state.doc.textLayers, newLayer],
          },
          activeTool: 'text',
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
          },
          selectedTextId: state.selectedTextId === id ? null : state.selectedTextId,
          editingTextId: state.editingTextId === id ? null : state.editingTextId,
        }));
      },

      duplicateTextLayer: (id) => {
        const source = get().doc.textLayers.find((layer) => layer.id === id);
        if (!source) return null;
        const nextId = createTextId();
        const copy: TextLayerState = {
          ...source,
          id: nextId,
          x: Math.min(0.88, source.x + 0.04),
          y: Math.min(0.88, source.y + 0.04),
        };
        set((state) => ({
          doc: {
            ...state.doc,
            textLayers: [...state.doc.textLayers, copy],
          },
          selectedTextId: nextId,
        }));
        return nextId;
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
        }

        set({ eyedropperTarget: null });
      },

      setActiveTool: (tool, openSheetOnMobile = true) => {
        set({
          activeTool: tool,
          mobileSheetOpen: openSheetOnMobile,
          eyedropperTarget: null,
        });
      },

      setSelectedTextId: (id) => set({ selectedTextId: id }),

      setEditingTextId: (id) => set({ editingTextId: id }),

      setMobileSheetOpen: (open) => set({ mobileSheetOpen: open }),

      setExportModalOpen: (open) => set({ exportModalOpen: open, eyedropperTarget: null }),

      setPhase2Feature: (feature) => set({ phase2Feature: feature }),

      setEyedropperTarget: (target) => set({ eyedropperTarget: target }),

      setViewportZoom: (zoom) =>
        set({ viewportZoom: Math.min(3, Math.max(0.5, Number(zoom.toFixed(2)))) }),

      setViewportPan: (pan) => set({ viewportPan: pan }),

      resetViewport: () => set({ viewportZoom: 1, viewportPan: { x: 0, y: 0 } }),

      setSnapGuides: (guides) => set({ snapGuides: guides }),

      setMobileTrashState: (dragging, hovering) =>
        set({ draggingTextOnMobile: dragging, hoveringMobileTrash: hovering }),

      showToast: (message, tone = 'neutral') => {
        toastSeq += 1;
        set({ toast: { id: toastSeq, message, tone } });
      },

      clearToast: () => set({ toast: null }),
    }),
    {
      limit: 40,
      partialize: (state) => ({ doc: state.doc }),
      equality: (past, current) => past.doc === current.doc,
    },
  ),
);
