import { create } from 'zustand';
import {
  projectRepository,
  type ProjectRepository,
} from '../../hub/storage/projectRepository';
import {
  DEFAULT_SLIDE_TITLE,
  MAX_HISTORY_STEPS,
  MAX_SLIDES_PER_DECK,
  MAX_TABLE_COLS,
  MAX_TABLE_ROWS,
} from '../constants/slideConfig';
import { buildBlankSlide, SLIDE_TEMPLATES } from '../constants/slideTemplates';
import { reflowElementsForRatio } from '../engine/slideGeometry';
import type {
  SlideAspectRatio,
  SlideBackground,
  SlideDeckPayload,
  SlideElement,
  SlidePage,
  SlidesError,
  SlideThemeId,
  SlideTransitionType,
} from '../types/slides.types';

export interface SlidesHistorySnapshot {
  aspectRatio: SlideAspectRatio;
  themeId: SlideThemeId;
  watermarkEnabled: boolean;
  slides: SlidePage[];
  activeSlideId: string;
}

export interface SlidesStoreState {
  projectId: string | null;
  title: string;
  createdAt: number;
  aspectRatio: SlideAspectRatio;
  themeId: SlideThemeId;
  watermarkEnabled: boolean;
  slides: SlidePage[];
  activeSlideId: string;
  selectedElementIds: string[];
  editingElementId: string | null;
  clipboard: SlideElement[];
  past: SlidesHistorySnapshot[];
  future: SlidesHistorySnapshot[];
  isPresenting: boolean;
  presentClickToReveal: boolean;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  lastError: SlidesError | null;
}

export interface SlidesStoreActions {
  initNewDeck: (projectId: string) => void;
  loadDeck: (projectId: string) => Promise<void>;
  persistNow: (thumbnailDataUrl?: string | null) => Promise<void>;
  setTitle: (title: string) => void;
  setAspectRatio: (ratio: SlideAspectRatio) => void;
  setThemeId: (themeId: SlideThemeId) => void;
  setWatermarkEnabled: (enabled: boolean) => void;
  selectSlide: (slideId: string) => void;
  addBlankSlide: () => boolean;
  addSlideFromTemplate: (templateId: string, themeOverride?: SlideThemeId) => boolean;
  applyTemplateToCurrentSlide: (templateId: string, themeOverride?: SlideThemeId) => void;
  duplicateSlide: (slideId: string) => boolean;
  deleteSlide: (slideId: string) => void;
  reorderSlides: (fromIndex: number, toIndex: number) => void;
  updateSlideBackground: (background: SlideBackground) => void;
  updateSlideTransition: (transition: SlideTransitionType) => void;
  updateSpeakerNotes: (notes: string) => void;

  selectElements: (ids: string[]) => void;
  toggleElementSelection: (id: string) => void;
  clearSelection: () => void;
  setEditingElementId: (id: string | null) => void;

  pushUndoSnapshot: () => void;
  addElement: (element: SlideElement) => void;
  updateElement: (
    elementId: string,
    patch: Partial<SlideElement>,
    options?: { recordHistory?: boolean },
  ) => void;
  updateElementsBatch: (
    updates: ReadonlyArray<{ id: string; patch: Partial<SlideElement> }>,
    options?: { recordHistory?: boolean },
  ) => void;
  deleteSelectedElements: () => void;
  duplicateSelectedElements: () => void;
  copySelectedElements: () => void;
  pasteClipboardElements: () => void;

  groupSelectedElements: () => void;
  ungroupSelectedElements: () => void;

  bringForward: (elementId: string) => void;
  sendBackward: (elementId: string) => void;
  bringToFront: (elementId: string) => void;
  sendToBack: (elementId: string) => void;
  reorderElementZIndex: (elementId: string, targetIndex: number) => void;
  toggleElementLock: (elementId: string) => void;
  toggleElementHidden: (elementId: string) => void;

  updateTableCell: (elementId: string, row: number, col: number, value: string) => void;
  addTableRow: (elementId: string) => void;
  removeTableRow: (elementId: string) => void;
  addTableCol: (elementId: string) => void;
  removeTableCol: (elementId: string) => void;

  undo: () => void;
  redo: () => void;
  setPresenting: (presenting: boolean) => void;
  setPresentClickToReveal: (enabled: boolean) => void;
  clearError: () => void;
  setError: (error: SlidesError) => void;
}

export type SlidesStore = SlidesStoreState & SlidesStoreActions;

let activeRepo: ProjectRepository = projectRepository;
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;

export function configureSlidesRepository(repo: ProjectRepository): void {
  activeRepo = repo;
}

function makeUuid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function cloneSlides(slides: SlidePage[]): SlidePage[] {
  return structuredClone(slides);
}

function takeSnapshot(state: SlidesStoreState): SlidesHistorySnapshot {
  return {
    aspectRatio: state.aspectRatio,
    themeId: state.themeId,
    watermarkEnabled: state.watermarkEnabled,
    slides: cloneSlides(state.slides),
    activeSlideId: state.activeSlideId,
  };
}

function pushHistory(
  past: SlidesHistorySnapshot[],
  snapshot: SlidesHistorySnapshot,
): SlidesHistorySnapshot[] {
  const next = [...past, snapshot];
  if (next.length > MAX_HISTORY_STEPS) {
    return next.slice(next.length - MAX_HISTORY_STEPS);
  }
  return next;
}

function normalizeZIndices(elements: SlideElement[]): SlideElement[] {
  const sorted = [...elements].sort((a, b) => a.zIndex - b.zIndex);
  return sorted.map((el, index) => ({ ...el, zIndex: index + 1 }));
}

function expandSelectionWithGroups(
  elements: ReadonlyArray<SlideElement>,
  rawIds: ReadonlyArray<string>,
): string[] {
  const result = new Set<string>();
  const groupIds = new Set<string>();
  for (const id of rawIds) {
    const el = elements.find((item) => item.id === id);
    if (!el) continue;
    result.add(el.id);
    if (el.groupId) groupIds.add(el.groupId);
  }
  if (groupIds.size > 0) {
    for (const el of elements) {
      if (el.groupId && groupIds.has(el.groupId)) {
        result.add(el.id);
      }
    }
  }
  return Array.from(result);
}

function isSlideDeckPayload(raw: unknown): raw is SlideDeckPayload {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return Array.isArray(obj.slides) && obj.slides.length > 0 && typeof obj.aspectRatio === 'string';
}

function buildInitialCoverSlide(): SlidePage {
  return SLIDE_TEMPLATES[0].buildPage('16:9', 'obsidian-glass');
}

const initialSlide = buildInitialCoverSlide();

export const useSlidesStore = create<SlidesStore>((set, get) => {
  const scheduleAutoSave = () => {
    if (autoSaveTimer) {
      clearTimeout(autoSaveTimer);
    }
    const { projectId } = get();
    if (!projectId) return;
    set({ saveStatus: 'saving' });
    autoSaveTimer = setTimeout(() => {
      autoSaveTimer = null;
      void get().persistNow();
    }, 800);
  };

  const updateActiveSlide = (
    updater: (slide: SlidePage) => SlidePage,
    options: { recordHistory?: boolean; scheduleSave?: boolean } = {},
  ) => {
    const { recordHistory = true, scheduleSave = true } = options;
    const state = get();
    const idx = state.slides.findIndex((s) => s.id === state.activeSlideId);
    if (idx < 0) return;

    const updatedSlides = state.slides.map((s, i) => (i === idx ? updater(s) : s));
    set({
      slides: updatedSlides,
      ...(recordHistory ? { past: pushHistory(state.past, takeSnapshot(state)), future: [] } : {}),
      lastError: null,
    });
    if (scheduleSave) scheduleAutoSave();
  };

  return {
    projectId: null,
    title: DEFAULT_SLIDE_TITLE,
    createdAt: Date.now(),
    aspectRatio: '16:9',
    themeId: 'obsidian-glass',
    watermarkEnabled: false,
    slides: [initialSlide],
    activeSlideId: initialSlide.id,
    selectedElementIds: [],
    editingElementId: null,
    clipboard: [],
    past: [],
    future: [],
    isPresenting: false,
    presentClickToReveal: false,
    saveStatus: 'idle',
    lastError: null,

    initNewDeck: (projectId) => {
      if (autoSaveTimer) {
        clearTimeout(autoSaveTimer);
        autoSaveTimer = null;
      }
      const cover = SLIDE_TEMPLATES[0].buildPage('16:9', 'obsidian-glass');
      set({
        projectId,
        title: DEFAULT_SLIDE_TITLE,
        createdAt: Date.now(),
        aspectRatio: '16:9',
        themeId: 'obsidian-glass',
        watermarkEnabled: false,
        slides: [cover],
        activeSlideId: cover.id,
        selectedElementIds: [],
        editingElementId: null,
        clipboard: [],
        past: [],
        future: [],
        isPresenting: false,
        saveStatus: 'idle',
        lastError: null,
      });
    },

    loadDeck: async (projectId) => {
      if (autoSaveTimer) {
        clearTimeout(autoSaveTimer);
        autoSaveTimer = null;
      }
      try {
        const record = await activeRepo.getById(projectId);
        if (record && record.kind === 'slides' && isSlideDeckPayload(record.payload)) {
          const payload = record.payload;
          const validSlides =
            payload.slides.length > 0
              ? payload.slides
              : [SLIDE_TEMPLATES[0].buildPage(payload.aspectRatio, payload.themeId ?? 'obsidian-glass')];
          set({
            projectId: record.id,
            title: record.title || DEFAULT_SLIDE_TITLE,
            createdAt: record.createdAt,
            aspectRatio: payload.aspectRatio,
            themeId: payload.themeId ?? 'obsidian-glass',
            watermarkEnabled: Boolean(payload.watermarkEnabled),
            slides: cloneSlides(validSlides),
            activeSlideId: validSlides[0].id,
            selectedElementIds: [],
            editingElementId: null,
            past: [],
            future: [],
            isPresenting: false,
            saveStatus: 'saved',
            lastError: null,
          });
          return;
        }
      } catch {
        // Fall through to initializing a clean deck if storage read fails
      }

      get().initNewDeck(projectId);
      scheduleAutoSave();
    },

    persistNow: async (thumbnailDataUrl) => {
      if (autoSaveTimer) {
        clearTimeout(autoSaveTimer);
        autoSaveTimer = null;
      }
      const state = get();
      if (!state.projectId) return;

      try {
        const existing = await activeRepo.getById(state.projectId);
        const payload: SlideDeckPayload = {
          aspectRatio: state.aspectRatio,
          themeId: state.themeId,
          slides: cloneSlides(state.slides),
          watermarkEnabled: state.watermarkEnabled,
        };
        await activeRepo.upsert({
          id: state.projectId,
          kind: 'slides',
          title: state.title.trim() || DEFAULT_SLIDE_TITLE,
          thumbnailDataUrl:
            thumbnailDataUrl !== undefined ? thumbnailDataUrl : existing?.thumbnailDataUrl ?? null,
          durationMs: null,
          aspectRatio: state.aspectRatio,
          slideCount: state.slides.length,
          createdAt: existing?.createdAt ?? state.createdAt,
          updatedAt: Date.now(),
          schemaVersion: 1,
          payload,
        });
        set({ saveStatus: 'saved' });
      } catch {
        set({
          saveStatus: 'error',
          lastError: {
            code: 'STORAGE_FAILED',
            message: '簡報自動儲存失敗，請檢查瀏覽器本機儲存空間。',
            recoverable: true,
          },
        });
      }
    },

    setTitle: (title) => {
      set({ title });
      scheduleAutoSave();
    },

    setAspectRatio: (nextRatio) => {
      const state = get();
      if (state.aspectRatio === nextRatio) return;
      const snapshot = takeSnapshot(state);
      const reflowedSlides = state.slides.map((slide) => ({
        ...slide,
        elements: reflowElementsForRatio(slide.elements, state.aspectRatio, nextRatio),
      }));
      set({
        aspectRatio: nextRatio,
        slides: reflowedSlides,
        past: pushHistory(state.past, snapshot),
        future: [],
        lastError: null,
      });
      scheduleAutoSave();
    },

    setThemeId: (themeId) => {
      set({ themeId });
      scheduleAutoSave();
    },

    setWatermarkEnabled: (enabled) => {
      const state = get();
      set({
        watermarkEnabled: enabled,
        past: pushHistory(state.past, takeSnapshot(state)),
        future: [],
      });
      scheduleAutoSave();
    },

    selectSlide: (slideId) => {
      const state = get();
      if (!state.slides.some((s) => s.id === slideId)) return;
      set({
        activeSlideId: slideId,
        selectedElementIds: [],
        editingElementId: null,
      });
    },

    addBlankSlide: () => {
      const state = get();
      if (state.slides.length >= MAX_SLIDES_PER_DECK) {
        set({
          lastError: {
            code: 'SLIDE_LIMIT_EXCEEDED',
            message: `單份簡報上限為 ${MAX_SLIDES_PER_DECK} 頁，請精簡後再新增。`,
            recoverable: true,
          },
        });
        return false;
      }
      const nextSlide = buildBlankSlide(state.aspectRatio, state.themeId);
      const activeIdx = state.slides.findIndex((s) => s.id === state.activeSlideId);
      const insertAt = activeIdx >= 0 ? activeIdx + 1 : state.slides.length;
      const nextSlides = [...state.slides];
      nextSlides.splice(insertAt, 0, nextSlide);

      set({
        slides: nextSlides,
        activeSlideId: nextSlide.id,
        selectedElementIds: [],
        editingElementId: null,
        past: pushHistory(state.past, takeSnapshot(state)),
        future: [],
        lastError: null,
      });
      scheduleAutoSave();
      return true;
    },

    addSlideFromTemplate: (templateId, themeOverride) => {
      const state = get();
      if (state.slides.length >= MAX_SLIDES_PER_DECK) {
        set({
          lastError: {
            code: 'SLIDE_LIMIT_EXCEEDED',
            message: `單份簡報上限為 ${MAX_SLIDES_PER_DECK} 頁，請精簡後再新增。`,
            recoverable: true,
          },
        });
        return false;
      }
      const spec = SLIDE_TEMPLATES.find((t) => t.id === templateId) ?? SLIDE_TEMPLATES[0];
      const nextSlide = spec.buildPage(state.aspectRatio, themeOverride ?? state.themeId);
      const activeIdx = state.slides.findIndex((s) => s.id === state.activeSlideId);
      const insertAt = activeIdx >= 0 ? activeIdx + 1 : state.slides.length;
      const nextSlides = [...state.slides];
      nextSlides.splice(insertAt, 0, nextSlide);

      set({
        slides: nextSlides,
        activeSlideId: nextSlide.id,
        selectedElementIds: [],
        editingElementId: null,
        past: pushHistory(state.past, takeSnapshot(state)),
        future: [],
        lastError: null,
      });
      scheduleAutoSave();
      return true;
    },

    applyTemplateToCurrentSlide: (templateId, themeOverride) => {
      const state = get();
      const spec = SLIDE_TEMPLATES.find((t) => t.id === templateId) ?? SLIDE_TEMPLATES[0];
      const generated = spec.buildPage(state.aspectRatio, themeOverride ?? state.themeId);
      updateActiveSlide((slide) => ({
        ...generated,
        id: slide.id,
      }));
      set({ selectedElementIds: [], editingElementId: null });
    },

    duplicateSlide: (slideId) => {
      const state = get();
      if (state.slides.length >= MAX_SLIDES_PER_DECK) {
        set({
          lastError: {
            code: 'SLIDE_LIMIT_EXCEEDED',
            message: `單份簡報上限為 ${MAX_SLIDES_PER_DECK} 頁，無法再複製投影片。`,
            recoverable: true,
          },
        });
        return false;
      }
      const idx = state.slides.findIndex((s) => s.id === slideId);
      if (idx < 0) return false;
      const source = state.slides[idx];
      const groupIdMap = new Map<string, string>();
      const cloned: SlidePage = {
        ...structuredClone(source),
        id: makeUuid('slide'),
        elements: source.elements.map((el) => {
          let nextGroupId = el.groupId;
          if (el.groupId) {
            if (!groupIdMap.has(el.groupId)) {
              groupIdMap.set(el.groupId, makeUuid('grp'));
            }
            nextGroupId = groupIdMap.get(el.groupId) ?? null;
          }
          return {
            ...structuredClone(el),
            id: makeUuid('el'),
            groupId: nextGroupId,
          };
        }),
      };

      const nextSlides = [...state.slides];
      nextSlides.splice(idx + 1, 0, cloned);

      set({
        slides: nextSlides,
        activeSlideId: cloned.id,
        selectedElementIds: [],
        editingElementId: null,
        past: pushHistory(state.past, takeSnapshot(state)),
        future: [],
        lastError: null,
      });
      scheduleAutoSave();
      return true;
    },

    deleteSlide: (slideId) => {
      const state = get();
      const idx = state.slides.findIndex((s) => s.id === slideId);
      if (idx < 0) return;

      const snapshot = takeSnapshot(state);

      // EC-02: Never allow 0 slides; deleting the sole remaining slide resets it to a blank slide
      if (state.slides.length <= 1) {
        const blank = buildBlankSlide(state.aspectRatio, state.themeId);
        set({
          slides: [blank],
          activeSlideId: blank.id,
          selectedElementIds: [],
          editingElementId: null,
          past: pushHistory(state.past, snapshot),
          future: [],
          lastError: null,
        });
        scheduleAutoSave();
        return;
      }

      const nextSlides = state.slides.filter((s) => s.id !== slideId);
      const nextActive =
        state.activeSlideId === slideId
          ? nextSlides[Math.min(idx, nextSlides.length - 1)].id
          : state.activeSlideId;

      set({
        slides: nextSlides,
        activeSlideId: nextActive,
        selectedElementIds: [],
        editingElementId: null,
        past: pushHistory(state.past, snapshot),
        future: [],
        lastError: null,
      });
      scheduleAutoSave();
    },

    reorderSlides: (fromIndex, toIndex) => {
      const state = get();
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= state.slides.length ||
        toIndex >= state.slides.length
      ) {
        return;
      }
      const nextSlides = [...state.slides];
      const [moved] = nextSlides.splice(fromIndex, 1);
      nextSlides.splice(toIndex, 0, moved);

      set({
        slides: nextSlides,
        past: pushHistory(state.past, takeSnapshot(state)),
        future: [],
      });
      scheduleAutoSave();
    },

    updateSlideBackground: (background) => {
      updateActiveSlide((slide) => ({ ...slide, background }));
    },

    updateSlideTransition: (transition) => {
      updateActiveSlide((slide) => ({ ...slide, transition }));
    },

    updateSpeakerNotes: (speakerNotes) => {
      updateActiveSlide((slide) => ({ ...slide, speakerNotes }), { recordHistory: false });
    },

    selectElements: (ids) => {
      const state = get();
      const slide = state.slides.find((s) => s.id === state.activeSlideId);
      if (!slide) return;
      const expanded = expandSelectionWithGroups(slide.elements, ids);
      set({
        selectedElementIds: expanded,
        editingElementId:
          state.editingElementId && expanded.includes(state.editingElementId)
            ? state.editingElementId
            : null,
      });
    },

    toggleElementSelection: (id) => {
      const state = get();
      const slide = state.slides.find((s) => s.id === state.activeSlideId);
      if (!slide) return;
      const target = slide.elements.find((e) => e.id === id);
      if (!target) return;

      const groupMembers = target.groupId
        ? slide.elements.filter((e) => e.groupId === target.groupId).map((e) => e.id)
        : [id];

      const isAlreadySelected = groupMembers.every((mid) => state.selectedElementIds.includes(mid));
      const next = isAlreadySelected
        ? state.selectedElementIds.filter((existing) => !groupMembers.includes(existing))
        : Array.from(new Set([...state.selectedElementIds, ...groupMembers]));

      set({ selectedElementIds: next, editingElementId: null });
    },

    clearSelection: () => set({ selectedElementIds: [], editingElementId: null }),

    setEditingElementId: (id) => set({ editingElementId: id }),

    pushUndoSnapshot: () => {
      const state = get();
      set({
        past: pushHistory(state.past, takeSnapshot(state)),
        future: [],
      });
    },

    addElement: (element) => {
      updateActiveSlide((slide) => {
        const maxZ = slide.elements.reduce((m, el) => Math.max(m, el.zIndex), 0);
        const withZ: SlideElement = { ...element, zIndex: maxZ + 1 };
        return {
          ...slide,
          elements: [...slide.elements, withZ],
        };
      });
      set({ selectedElementIds: [element.id], editingElementId: null });
    },

    updateElement: (elementId, patch, options = {}) => {
      const { recordHistory = true } = options;
      updateActiveSlide(
        (slide) => ({
          ...slide,
          elements: slide.elements.map((el) => {
            if (el.id !== elementId) return el;
            return { ...el, ...patch } as SlideElement;
          }),
        }),
        { recordHistory },
      );
    },

    updateElementsBatch: (updates, options = {}) => {
      if (updates.length === 0) return;
      const { recordHistory = false } = options;
      const updateMap = new Map(updates.map((u) => [u.id, u.patch]));
      updateActiveSlide(
        (slide) => ({
          ...slide,
          elements: slide.elements.map((el) => {
            const patch = updateMap.get(el.id);
            if (!patch) return el;
            return { ...el, ...patch } as SlideElement;
          }),
        }),
        { recordHistory },
      );
    },

    deleteSelectedElements: () => {
      const state = get();
      if (state.selectedElementIds.length === 0) return;
      const slide = state.slides.find((s) => s.id === state.activeSlideId);
      if (!slide) return;

      // EC-04: Locked elements cannot be deleted
      const deletableIds = new Set(
        slide.elements
          .filter((el) => state.selectedElementIds.includes(el.id) && !el.locked)
          .map((el) => el.id),
      );
      if (deletableIds.size === 0) return;

      updateActiveSlide((s) => ({
        ...s,
        elements: normalizeZIndices(s.elements.filter((el) => !deletableIds.has(el.id))),
      }));
      set({
        selectedElementIds: state.selectedElementIds.filter((id) => !deletableIds.has(id)),
        editingElementId: null,
      });
    },

    duplicateSelectedElements: () => {
      const state = get();
      if (state.selectedElementIds.length === 0) return;
      const slide = state.slides.find((s) => s.id === state.activeSlideId);
      if (!slide) return;

      const targets = slide.elements.filter((el) => state.selectedElementIds.includes(el.id));
      if (targets.length === 0) return;

      const groupMap = new Map<string, string>();
      const maxZ = slide.elements.reduce((m, el) => Math.max(m, el.zIndex), 0);
      const clones: SlideElement[] = targets.map((el, idx) => {
        let nextGroupId = el.groupId;
        if (el.groupId) {
          if (!groupMap.has(el.groupId)) groupMap.set(el.groupId, makeUuid('grp'));
          nextGroupId = groupMap.get(el.groupId) ?? null;
        }
        return {
          ...structuredClone(el),
          id: makeUuid('el'),
          groupId: nextGroupId,
          locked: false,
          x: Math.round(el.x + 28),
          y: Math.round(el.y + 28),
          zIndex: maxZ + idx + 1,
        };
      });

      updateActiveSlide((s) => ({
        ...s,
        elements: [...s.elements, ...clones],
      }));
      set({ selectedElementIds: clones.map((c) => c.id), editingElementId: null });
    },

    copySelectedElements: () => {
      const state = get();
      const slide = state.slides.find((s) => s.id === state.activeSlideId);
      if (!slide || state.selectedElementIds.length === 0) return;
      const targets = slide.elements.filter((el) => state.selectedElementIds.includes(el.id));
      if (targets.length === 0) return;
      set({ clipboard: structuredClone(targets) });
    },

    pasteClipboardElements: () => {
      const state = get();
      if (state.clipboard.length === 0) return;
      const slide = state.slides.find((s) => s.id === state.activeSlideId);
      if (!slide) return;

      const groupMap = new Map<string, string>();
      const maxZ = slide.elements.reduce((m, el) => Math.max(m, el.zIndex), 0);
      const pasted: SlideElement[] = state.clipboard.map((el, idx) => {
        let nextGroupId = el.groupId;
        if (el.groupId) {
          if (!groupMap.has(el.groupId)) groupMap.set(el.groupId, makeUuid('grp'));
          nextGroupId = groupMap.get(el.groupId) ?? null;
        }
        return {
          ...structuredClone(el),
          id: makeUuid('el'),
          groupId: nextGroupId,
          locked: false,
          x: Math.round(el.x + 24),
          y: Math.round(el.y + 24),
          zIndex: maxZ + idx + 1,
        };
      });

      updateActiveSlide((s) => ({
        ...s,
        elements: [...s.elements, ...pasted],
      }));
      // Shift clipboard offset so repeated Ctrl+V cascades neatly
      set({
        clipboard: pasted.map((el) => structuredClone(el)),
        selectedElementIds: pasted.map((el) => el.id),
        editingElementId: null,
      });
    },

    groupSelectedElements: () => {
      const state = get();
      if (state.selectedElementIds.length < 2) return;
      const newGroupId = makeUuid('grp');
      const selectedSet = new Set(state.selectedElementIds);
      updateActiveSlide((slide) => ({
        ...slide,
        elements: slide.elements.map((el) =>
          selectedSet.has(el.id) ? { ...el, groupId: newGroupId } : el,
        ),
      }));
    },

    ungroupSelectedElements: () => {
      const state = get();
      if (state.selectedElementIds.length === 0) return;
      const selectedSet = new Set(state.selectedElementIds);
      updateActiveSlide((slide) => ({
        ...slide,
        elements: slide.elements.map((el) =>
          selectedSet.has(el.id) ? { ...el, groupId: null } : el,
        ),
      }));
    },

    bringForward: (elementId) => {
      updateActiveSlide((slide) => {
        const sorted = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex);
        const idx = sorted.findIndex((e) => e.id === elementId);
        if (idx < 0 || idx === sorted.length - 1) return slide;
        [sorted[idx], sorted[idx + 1]] = [sorted[idx + 1], sorted[idx]];
        return { ...slide, elements: sorted.map((el, i) => ({ ...el, zIndex: i + 1 })) };
      });
    },

    sendBackward: (elementId) => {
      updateActiveSlide((slide) => {
        const sorted = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex);
        const idx = sorted.findIndex((e) => e.id === elementId);
        if (idx <= 0) return slide;
        [sorted[idx], sorted[idx - 1]] = [sorted[idx - 1], sorted[idx]];
        return { ...slide, elements: sorted.map((el, i) => ({ ...el, zIndex: i + 1 })) };
      });
    },

    bringToFront: (elementId) => {
      updateActiveSlide((slide) => {
        const sorted = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex);
        const idx = sorted.findIndex((e) => e.id === elementId);
        if (idx < 0 || idx === sorted.length - 1) return slide;
        const [item] = sorted.splice(idx, 1);
        sorted.push(item);
        return { ...slide, elements: sorted.map((el, i) => ({ ...el, zIndex: i + 1 })) };
      });
    },

    sendToBack: (elementId) => {
      updateActiveSlide((slide) => {
        const sorted = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex);
        const idx = sorted.findIndex((e) => e.id === elementId);
        if (idx <= 0) return slide;
        const [item] = sorted.splice(idx, 1);
        sorted.unshift(item);
        return { ...slide, elements: sorted.map((el, i) => ({ ...el, zIndex: i + 1 })) };
      });
    },

    reorderElementZIndex: (elementId, targetIndex) => {
      updateActiveSlide((slide) => {
        const sorted = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex);
        const currentIdx = sorted.findIndex((e) => e.id === elementId);
        if (currentIdx < 0) return slide;
        const clampedTarget = Math.max(0, Math.min(sorted.length - 1, targetIndex));
        if (clampedTarget === currentIdx) return slide;
        const [moved] = sorted.splice(currentIdx, 1);
        sorted.splice(clampedTarget, 0, moved);
        return { ...slide, elements: sorted.map((el, i) => ({ ...el, zIndex: i + 1 })) };
      });
    },

    toggleElementLock: (elementId) => {
      updateActiveSlide((slide) => ({
        ...slide,
        elements: slide.elements.map((el) =>
          el.id === elementId ? { ...el, locked: !el.locked } : el,
        ),
      }));
    },

    toggleElementHidden: (elementId) => {
      updateActiveSlide((slide) => ({
        ...slide,
        elements: slide.elements.map((el) =>
          el.id === elementId ? { ...el, hidden: !el.hidden } : el,
        ),
      }));
    },

    updateTableCell: (elementId, row, col, value) => {
      updateActiveSlide(
        (slide) => ({
          ...slide,
          elements: slide.elements.map((el) => {
            if (el.id !== elementId || el.type !== 'table') return el;
            const nextCells = el.cells.map((r, rIdx) =>
              rIdx === row ? r.map((c, cIdx) => (cIdx === col ? value : c)) : r,
            );
            return { ...el, cells: nextCells };
          }),
        }),
        { recordHistory: false },
      );
    },

    addTableRow: (elementId) => {
      updateActiveSlide((slide) => ({
        ...slide,
        elements: slide.elements.map((el) => {
          if (el.id !== elementId || el.type !== 'table' || el.rows >= MAX_TABLE_ROWS) return el;
          const newRow = Array.from({ length: el.cols }, () => '');
          return {
            ...el,
            rows: el.rows + 1,
            cells: [...el.cells, newRow],
          };
        }),
      }));
    },

    removeTableRow: (elementId) => {
      updateActiveSlide((slide) => ({
        ...slide,
        elements: slide.elements.map((el) => {
          if (el.id !== elementId || el.type !== 'table' || el.rows <= 1) return el;
          return {
            ...el,
            rows: el.rows - 1,
            cells: el.cells.slice(0, el.rows - 1),
          };
        }),
      }));
    },

    addTableCol: (elementId) => {
      updateActiveSlide((slide) => ({
        ...slide,
        elements: slide.elements.map((el) => {
          if (el.id !== elementId || el.type !== 'table' || el.cols >= MAX_TABLE_COLS) return el;
          return {
            ...el,
            cols: el.cols + 1,
            cells: el.cells.map((r) => [...r, '']),
          };
        }),
      }));
    },

    removeTableCol: (elementId) => {
      updateActiveSlide((slide) => ({
        ...slide,
        elements: slide.elements.map((el) => {
          if (el.id !== elementId || el.type !== 'table' || el.cols <= 1) return el;
          return {
            ...el,
            cols: el.cols - 1,
            cells: el.cells.map((r) => r.slice(0, el.cols - 1)),
          };
        }),
      }));
    },

    undo: () => {
      const state = get();
      if (state.past.length === 0) return;
      const previous = state.past[state.past.length - 1];
      const currentSnapshot = takeSnapshot(state);
      set({
        aspectRatio: previous.aspectRatio,
        themeId: previous.themeId,
        watermarkEnabled: previous.watermarkEnabled,
        slides: cloneSlides(previous.slides),
        activeSlideId: previous.activeSlideId,
        selectedElementIds: [],
        editingElementId: null,
        past: state.past.slice(0, -1),
        future: [currentSnapshot, ...state.future].slice(0, MAX_HISTORY_STEPS),
      });
      scheduleAutoSave();
    },

    redo: () => {
      const state = get();
      if (state.future.length === 0) return;
      const next = state.future[0];
      const currentSnapshot = takeSnapshot(state);
      set({
        aspectRatio: next.aspectRatio,
        themeId: next.themeId,
        watermarkEnabled: next.watermarkEnabled,
        slides: cloneSlides(next.slides),
        activeSlideId: next.activeSlideId,
        selectedElementIds: [],
        editingElementId: null,
        past: pushHistory(state.past, currentSnapshot),
        future: state.future.slice(1),
      });
      scheduleAutoSave();
    },

    setPresenting: (presenting) =>
      set({
        isPresenting: presenting,
        editingElementId: null,
      }),

    setPresentClickToReveal: (enabled) => set({ presentClickToReveal: enabled }),

    clearError: () => set({ lastError: null }),

    setError: (error) => set({ lastError: error }),
  };
});
