import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_ADJUSTMENT_PARAMS } from '../constants/adjustmentParams';
import { createPresetRepository } from '../storage/presetRepository';
import {
  hasUnsavedAdjustmentChanges,
  MAX_UNDO_DEPTH,
  setPresetRepositoryForTesting,
  useAdjustmentStore,
} from '../store/useAdjustmentStore';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('useAdjustmentStore session state machine & isolated Undo/Redo', () => {
  beforeEach(() => {
    const repo = createPresetRepository({
      indexedDbFactory: null,
      localStorageRef: createMemoryStorage(),
    });
    setPresetRepositoryForTesting(repo);
    useAdjustmentStore.getState().closeSession();
    useAdjustmentStore.setState({ presets: [], presetsLoaded: false });
  });

  it('snapshots initial params cleanly and collapses continuous previews into a single undo step', () => {
    const store = useAdjustmentStore.getState();
    store.openSession({ ...DEFAULT_ADJUSTMENT_PARAMS, exposure: 10 });

    expect(useAdjustmentStore.getState().isOpen).toBe(true);
    expect(useAdjustmentStore.getState().committedSnapshot.exposure).toBe(10);
    expect(useAdjustmentStore.getState().undoStack).toHaveLength(0);

    // Simulate high-frequency slider scrubbing
    store.setParamPreview('exposure', 15);
    store.setParamPreview('exposure', 24);
    store.setParamPreview('exposure', 32);
    expect(useAdjustmentStore.getState().undoStack).toHaveLength(0);
    expect(useAdjustmentStore.getState().draftParams.exposure).toBe(32);

    // Pointerup commits a single step
    store.commitParamStep();
    expect(useAdjustmentStore.getState().undoStack).toHaveLength(1);
    expect(useAdjustmentStore.getState().undoStack[0].exposure).toBe(10);

    // Redundant commit without changes is a no-op
    store.commitParamStep();
    expect(useAdjustmentStore.getState().undoStack).toHaveLength(1);

    // Undo restores snapshot, redo brings back 32
    store.undo();
    expect(useAdjustmentStore.getState().draftParams.exposure).toBe(10);
    expect(useAdjustmentStore.getState().redoStack).toHaveLength(1);

    store.redo();
    expect(useAdjustmentStore.getState().draftParams.exposure).toBe(32);
    expect(useAdjustmentStore.getState().redoStack).toHaveLength(0);
  });

  it('supports undoable single-param reset, resetAllParams, and ignores redundant zero resets', () => {
    const store = useAdjustmentStore.getState();
    store.openSession({ ...DEFAULT_ADJUSTMENT_PARAMS });

    // Resetting an already-default param must not push an undo entry
    store.resetParam('contrast');
    expect(useAdjustmentStore.getState().undoStack).toHaveLength(0);

    store.setParamPreview('exposure', 40);
    store.commitParamStep();
    store.setParamPreview('temperature', -25);
    store.commitParamStep();

    store.resetParam('exposure');
    expect(useAdjustmentStore.getState().draftParams.exposure).toBe(0);
    expect(useAdjustmentStore.getState().draftParams.temperature).toBe(-25);

    store.undo();
    expect(useAdjustmentStore.getState().draftParams.exposure).toBe(40);

    store.resetAllParams();
    expect(useAdjustmentStore.getState().draftParams).toEqual(DEFAULT_ADJUSTMENT_PARAMS);

    store.undo();
    expect(useAdjustmentStore.getState().draftParams.exposure).toBe(40);
    expect(useAdjustmentStore.getState().draftParams.temperature).toBe(-25);
  });

  it('caps undoStack at MAX_UNDO_DEPTH (40) steps', () => {
    const store = useAdjustmentStore.getState();
    store.openSession({ ...DEFAULT_ADJUSTMENT_PARAMS });

    for (let i = 1; i <= MAX_UNDO_DEPTH + 12; i += 1) {
      store.setParamPreview('exposure', (i % 100) + 1);
      store.commitParamStep();
    }

    expect(useAdjustmentStore.getState().undoStack).toHaveLength(MAX_UNDO_DEPTH);
  });

  it('saves, applies (with undo), and deletes custom presets', async () => {
    const store = useAdjustmentStore.getState();
    store.openSession({ ...DEFAULT_ADJUSTMENT_PARAMS });

    store.setParamPreview('temperature', 28);
    store.setParamPreview('fade', 18);
    store.commitParamStep();

    const saveRes = await store.saveCurrentAsPreset('暖調暗房');
    expect(saveRes.ok).toBe(true);
    if (!saveRes.ok) return;

    store.resetAllParams();
    expect(useAdjustmentStore.getState().draftParams.temperature).toBe(0);

    // Applying preset pushes undo step
    store.applyPreset(saveRes.value);
    expect(useAdjustmentStore.getState().draftParams.temperature).toBe(28);
    expect(useAdjustmentStore.getState().draftParams.fade).toBe(18);
    expect(hasUnsavedAdjustmentChanges(useAdjustmentStore.getState())).toBe(true);

    store.undo();
    expect(useAdjustmentStore.getState().draftParams.temperature).toBe(0);

    const delRes = await store.deletePreset(saveRes.value.id);
    expect(delRes.ok).toBe(true);
    expect(useAdjustmentStore.getState().presets).toHaveLength(0);
  });

  it('switches activeParam automatically when switching category tabs', () => {
    const store = useAdjustmentStore.getState();
    store.openSession({ ...DEFAULT_ADJUSTMENT_PARAMS });
    expect(useAdjustmentStore.getState().activeTab).toBe('light');
    expect(useAdjustmentStore.getState().activeParam).toBe('exposure');

    store.setActiveTab('color');
    expect(useAdjustmentStore.getState().activeParam).toBe('temperature');

    store.setActiveTab('detail');
    expect(useAdjustmentStore.getState().activeParam).toBe('clarity');

    store.setActiveTab('presets');
    expect(useAdjustmentStore.getState().activeTab).toBe('presets');
    expect(useAdjustmentStore.getState().activeParam).toBe('clarity');
  });
});
