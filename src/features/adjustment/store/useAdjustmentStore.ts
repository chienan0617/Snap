import { create } from 'zustand';
import {
  ADJUSTMENT_PARAM_MAP,
  DEFAULT_ADJUSTMENT_PARAMS,
  getParamsByGroup,
} from '../constants/adjustmentParams';
import {
  areParamsEqual,
  clampParam,
  createDefaultAdjustmentParams,
  isDefaultParams,
  sanitizeAdjustmentParams,
} from '../engine/mathUtils';
import {
  createPresetRepository,
  type PresetRepository,
} from '../storage/presetRepository';
import type {
  AdjustmentError,
  AdjustmentGroupId,
  AdjustmentParamKey,
  AdjustmentParams,
  AdjustmentPreset,
  HistogramData,
  RendererBackend,
  Result,
} from '../types/adjustment.types';

export type AdjustmentTabId = AdjustmentGroupId | 'presets';
export type AdjustmentSessionStatus =
  | 'idle'
  | 'initializing'
  | 'editing'
  | 'committing'
  | 'cancelling';

export const MAX_UNDO_DEPTH = 40;

export interface OpenSessionOptions {
  defaultHistogramVisible?: boolean;
  activeStyleFilterLabel?: string | null;
}

export interface AdjustmentStoreState {
  isOpen: boolean;
  status: AdjustmentSessionStatus;
  rendererBackend: RendererBackend;
  committedSnapshot: AdjustmentParams;
  lastCommittedStep: AdjustmentParams;
  draftParams: AdjustmentParams;
  activeTab: AdjustmentTabId;
  activeParam: AdjustmentParamKey;
  isComparingOriginal: boolean;
  isHistogramVisible: boolean;
  histogram: HistogramData | null;
  undoStack: AdjustmentParams[];
  redoStack: AdjustmentParams[];
  presets: AdjustmentPreset[];
  presetsLoaded: boolean;
  lastError: AdjustmentError | null;
  pendingCancelConfirm: boolean;
  zoomLevel: 1 | 2;
  panOffset: { x: number; y: number };
  activeStyleFilterLabel: string | null;
}

export interface AdjustmentStoreActions {
  openSession: (
    initialParams: AdjustmentParams,
    options?: OpenSessionOptions,
  ) => void;
  closeSession: () => void;
  setStatus: (status: AdjustmentSessionStatus) => void;
  setParamPreview: (key: AdjustmentParamKey, value: number) => void;
  commitParamStep: () => void;
  resetParam: (key: AdjustmentParamKey) => void;
  resetAllParams: () => void;
  undo: () => void;
  redo: () => void;
  setActiveTab: (tab: AdjustmentTabId) => void;
  setActiveParam: (key: AdjustmentParamKey) => void;
  setComparingOriginal: (comparing: boolean) => void;
  toggleHistogram: () => void;
  setHistogramVisible: (visible: boolean) => void;
  setHistogramData: (data: HistogramData | null) => void;
  setRendererBackend: (backend: RendererBackend) => void;
  setLastError: (error: AdjustmentError | null) => void;
  setPendingCancelConfirm: (pending: boolean) => void;
  setZoomLevel: (zoom: 1 | 2) => void;
  toggleZoom: () => void;
  setPanOffset: (pan: { x: number; y: number }) => void;
  loadPresets: () => Promise<Result<AdjustmentPreset[]>>;
  saveCurrentAsPreset: (name: string) => Promise<Result<AdjustmentPreset>>;
  applyPreset: (preset: AdjustmentPreset) => void;
  deletePreset: (id: string) => Promise<Result<void>>;
}

let activePresetRepository: PresetRepository = createPresetRepository();

export function setPresetRepositoryForTesting(repo: PresetRepository): void {
  activePresetRepository = repo;
}

function pushHistory(
  stack: AdjustmentParams[],
  entry: AdjustmentParams,
): AdjustmentParams[] {
  const next = [...stack, { ...entry }];
  if (next.length > MAX_UNDO_DEPTH) {
    return next.slice(next.length - MAX_UNDO_DEPTH);
  }
  return next;
}

const INITIAL_STATE: AdjustmentStoreState = {
  isOpen: false,
  status: 'idle',
  rendererBackend: 'webgl2',
  committedSnapshot: createDefaultAdjustmentParams(),
  lastCommittedStep: createDefaultAdjustmentParams(),
  draftParams: createDefaultAdjustmentParams(),
  activeTab: 'light',
  activeParam: 'exposure',
  isComparingOriginal: false,
  isHistogramVisible: false,
  histogram: null,
  undoStack: [],
  redoStack: [],
  presets: [],
  presetsLoaded: false,
  lastError: null,
  pendingCancelConfirm: false,
  zoomLevel: 1,
  panOffset: { x: 0, y: 0 },
  activeStyleFilterLabel: null,
};

export const useAdjustmentStore = create<
  AdjustmentStoreState & AdjustmentStoreActions
>((set, get) => ({
  ...INITIAL_STATE,

  openSession: (initialParams, options) => {
    const clean = sanitizeAdjustmentParams(initialParams);
    set({
      isOpen: true,
      status: 'initializing',
      rendererBackend: 'webgl2',
      committedSnapshot: { ...clean },
      lastCommittedStep: { ...clean },
      draftParams: { ...clean },
      activeTab: 'light',
      activeParam: 'exposure',
      isComparingOriginal: false,
      isHistogramVisible: options?.defaultHistogramVisible ?? false,
      histogram: null,
      undoStack: [],
      redoStack: [],
      lastError: null,
      pendingCancelConfirm: false,
      zoomLevel: 1,
      panOffset: { x: 0, y: 0 },
      activeStyleFilterLabel: options?.activeStyleFilterLabel ?? null,
    });
  },

  closeSession: () => {
    set({
      isOpen: false,
      status: 'idle',
      isComparingOriginal: false,
      histogram: null,
      undoStack: [],
      redoStack: [],
      pendingCancelConfirm: false,
      zoomLevel: 1,
      panOffset: { x: 0, y: 0 },
      activeStyleFilterLabel: null,
      lastError: null,
    });
  },

  setStatus: (status) => set({ status }),

  setParamPreview: (key, value) => {
    const clamped = clampParam(key, value);
    set((state) => {
      if (state.draftParams[key] === clamped) return state;
      return {
        draftParams: {
          ...state.draftParams,
          [key]: clamped,
        },
        pendingCancelConfirm: false,
      };
    });
  },

  commitParamStep: () => {
    set((state) => {
      if (areParamsEqual(state.draftParams, state.lastCommittedStep)) {
        return state;
      }
      return {
        undoStack: pushHistory(state.undoStack, state.lastCommittedStep),
        redoStack: [],
        lastCommittedStep: { ...state.draftParams },
      };
    });
  },

  resetParam: (key) => {
    const defaultVal = ADJUSTMENT_PARAM_MAP[key].defaultValue;
    set((state) => {
      if (state.draftParams[key] === defaultVal) {
        return state;
      }
      const nextDraft: AdjustmentParams = {
        ...state.draftParams,
        [key]: defaultVal,
      };
      return {
        undoStack: pushHistory(state.undoStack, state.lastCommittedStep),
        redoStack: [],
        draftParams: nextDraft,
        lastCommittedStep: { ...nextDraft },
        pendingCancelConfirm: false,
      };
    });
  },

  resetAllParams: () => {
    set((state) => {
      if (isDefaultParams(state.draftParams)) {
        return state;
      }
      const fresh = createDefaultAdjustmentParams();
      return {
        undoStack: pushHistory(state.undoStack, state.lastCommittedStep),
        redoStack: [],
        draftParams: fresh,
        lastCommittedStep: { ...fresh },
        pendingCancelConfirm: false,
      };
    });
  },

  undo: () => {
    set((state) => {
      if (state.undoStack.length === 0) return state;
      const previous = state.undoStack[state.undoStack.length - 1];
      const nextUndo = state.undoStack.slice(0, -1);
      const nextRedo = pushHistory(state.redoStack, state.draftParams);
      return {
        undoStack: nextUndo,
        redoStack: nextRedo,
        draftParams: { ...previous },
        lastCommittedStep: { ...previous },
        pendingCancelConfirm: false,
      };
    });
  },

  redo: () => {
    set((state) => {
      if (state.redoStack.length === 0) return state;
      const restored = state.redoStack[state.redoStack.length - 1];
      const nextRedo = state.redoStack.slice(0, -1);
      const nextUndo = pushHistory(state.undoStack, state.draftParams);
      return {
        undoStack: nextUndo,
        redoStack: nextRedo,
        draftParams: { ...restored },
        lastCommittedStep: { ...restored },
        pendingCancelConfirm: false,
      };
    });
  },

  setActiveTab: (tab) => {
    set((state) => {
      if (tab === 'presets') {
        return { activeTab: tab };
      }
      const currentMeta = ADJUSTMENT_PARAM_MAP[state.activeParam];
      if (currentMeta.group === tab) {
        return { activeTab: tab };
      }
      const firstInGroup = getParamsByGroup(tab)[0];
      return {
        activeTab: tab,
        activeParam: firstInGroup ? firstInGroup.key : state.activeParam,
      };
    });
  },

  setActiveParam: (key) => {
    const meta = ADJUSTMENT_PARAM_MAP[key];
    set({
      activeParam: key,
      activeTab: meta.group,
    });
  },

  setComparingOriginal: (comparing) => set({ isComparingOriginal: comparing }),

  toggleHistogram: () =>
    set((state) => ({ isHistogramVisible: !state.isHistogramVisible })),

  setHistogramVisible: (visible) => set({ isHistogramVisible: visible }),

  setHistogramData: (data) => set({ histogram: data }),

  setRendererBackend: (backend) => set({ rendererBackend: backend }),

  setLastError: (error) => set({ lastError: error }),

  setPendingCancelConfirm: (pending) => set({ pendingCancelConfirm: pending }),

  setZoomLevel: (zoom) =>
    set({
      zoomLevel: zoom,
      panOffset: zoom === 1 ? { x: 0, y: 0 } : get().panOffset,
    }),

  toggleZoom: () =>
    set((state) => {
      const nextZoom = state.zoomLevel === 1 ? 2 : 1;
      return {
        zoomLevel: nextZoom,
        panOffset: nextZoom === 1 ? { x: 0, y: 0 } : state.panOffset,
      };
    }),

  setPanOffset: (pan) => set({ panOffset: pan }),

  loadPresets: async () => {
    const res = await activePresetRepository.list();
    if (res.ok) {
      set({ presets: res.value, presetsLoaded: true, lastError: null });
    } else {
      set({ presetsLoaded: true, lastError: res.error });
    }
    return res;
  },

  saveCurrentAsPreset: async (name) => {
    const res = await activePresetRepository.save(name, get().draftParams);
    if (res.ok) {
      set((state) => ({
        presets: [res.value, ...state.presets],
        lastError: null,
      }));
    } else {
      set({ lastError: res.error });
    }
    return res;
  },

  applyPreset: (preset) => {
    const clean = sanitizeAdjustmentParams(preset.params);
    set((state) => {
      if (areParamsEqual(state.draftParams, clean)) {
        return state;
      }
      return {
        undoStack: pushHistory(state.undoStack, state.lastCommittedStep),
        redoStack: [],
        draftParams: { ...clean },
        lastCommittedStep: { ...clean },
        pendingCancelConfirm: false,
      };
    });
  },

  deletePreset: async (id) => {
    const res = await activePresetRepository.remove(id);
    if (res.ok) {
      set((state) => ({
        presets: state.presets.filter((p) => p.id !== id),
        lastError: null,
      }));
    } else {
      set({ lastError: res.error });
    }
    return res;
  },
}));

export function hasUnsavedAdjustmentChanges(
  state: Pick<AdjustmentStoreState, 'draftParams' | 'committedSnapshot'>,
): boolean {
  return !areParamsEqual(state.draftParams, state.committedSnapshot);
}

export { DEFAULT_ADJUSTMENT_PARAMS };
