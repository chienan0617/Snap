import { beforeEach, describe, expect, it } from 'vitest';
import { createProjectRepository } from '../../hub/storage/projectRepository';
import { DEFAULT_ELEMENT_ANIMATION, MAX_HISTORY_STEPS, MAX_SLIDES_PER_DECK } from '../constants/slideConfig';
import { configureSlidesRepository, useSlidesStore } from '../store/useSlidesStore';
import type { ShapeSlideElement, TextSlideElement } from '../types/slides.types';

function makeSampleText(id: string, x = 120, y = 140): TextSlideElement {
  return {
    id,
    type: 'text',
    groupId: null,
    x,
    y,
    width: 360,
    height: 100,
    rotationDeg: 0,
    opacity: 1,
    zIndex: 1,
    locked: false,
    hidden: false,
    animation: { ...DEFAULT_ELEMENT_ANIMATION },
    text: `文字 ${id}`,
    fontFamily: '"IBM Plex Sans", "Noto Sans TC", sans-serif',
    fontSize: 36,
    fontWeight: 600,
    italic: false,
    underline: false,
    align: 'left',
    color: '#F4F5F7',
    backgroundColor: null,
    lineHeight: 1.4,
    shadow: false,
  };
}

function makeSampleShape(id: string): ShapeSlideElement {
  return {
    id,
    type: 'shape',
    groupId: null,
    x: 400,
    y: 300,
    width: 240,
    height: 160,
    rotationDeg: 0,
    opacity: 1,
    zIndex: 2,
    locked: false,
    hidden: false,
    animation: { ...DEFAULT_ELEMENT_ANIMATION },
    shapeKind: 'glass-card',
    fillColor: 'rgba(255,255,255,0.08)',
    strokeColor: 'rgba(255,255,255,0.2)',
    strokeWidth: 2,
    borderRadius: 20,
    glassBlurPx: 18,
  };
}

describe('useSlidesStore', () => {
  beforeEach(() => {
    const repo = createProjectRepository({ photoDraftsBridge: null, forceMemory: true });
    configureSlidesRepository(repo);
    useSlidesStore.getState().initNewDeck('slides_test_1');
  });

  it('enforces the 60-slide ceiling (EC-01) and never drops below 1 slide (EC-02)', () => {
    const store = useSlidesStore.getState();
    expect(store.slides).toHaveLength(1);

    // Deleting the sole slide keeps 1 blank slide
    store.deleteSlide(store.slides[0].id);
    expect(useSlidesStore.getState().slides).toHaveLength(1);
    expect(useSlidesStore.getState().slides[0].elements).toHaveLength(0);

    // Fill up to 60 slides
    for (let i = 1; i < MAX_SLIDES_PER_DECK; i += 1) {
      expect(useSlidesStore.getState().addBlankSlide()).toBe(true);
    }
    expect(useSlidesStore.getState().slides).toHaveLength(MAX_SLIDES_PER_DECK);

    // 61st slide blocked with SLIDE_LIMIT_EXCEEDED
    expect(useSlidesStore.getState().addBlankSlide()).toBe(false);
    expect(useSlidesStore.getState().lastError?.code).toBe('SLIDE_LIMIT_EXCEEDED');
  });

  it('reorders slides, groups & ungroups elements, respects lock guard (EC-04), and pastes with offset', () => {
    const s = useSlidesStore.getState();
    s.addSlideFromTemplate('data-chart');
    const [firstId, secondId] = useSlidesStore.getState().slides.map((sl) => sl.id);

    useSlidesStore.getState().reorderSlides(0, 1);
    expect(useSlidesStore.getState().slides.map((sl) => sl.id)).toEqual([secondId, firstId]);

    // Add two elements, group them, confirm selecting one selects both
    const t1 = makeSampleText('t1', 100, 120);
    const sh1 = makeSampleShape('sh1');
    useSlidesStore.getState().addElement(t1);
    useSlidesStore.getState().addElement(sh1);

    useSlidesStore.getState().selectElements(['t1', 'sh1']);
    useSlidesStore.getState().groupSelectedElements();

    const active = useSlidesStore
      .getState()
      .slides.find((sl) => sl.id === useSlidesStore.getState().activeSlideId);
    const elT1 = active?.elements.find((e) => e.id === 't1');
    const elSh1 = active?.elements.find((e) => e.id === 'sh1');
    expect(elT1?.groupId).not.toBeNull();
    expect(elT1?.groupId).toBe(elSh1?.groupId);

    // Selecting only t1 expands to whole group
    useSlidesStore.getState().selectElements(['t1']);
    expect(useSlidesStore.getState().selectedElementIds).toHaveLength(2);

    // Copy & paste creates offset clones with new IDs
    useSlidesStore.getState().copySelectedElements();
    useSlidesStore.getState().pasteClipboardElements();
    const afterPaste = useSlidesStore
      .getState()
      .slides.find((sl) => sl.id === useSlidesStore.getState().activeSlideId);
    const pastedIds = useSlidesStore.getState().selectedElementIds;
    expect(pastedIds).toHaveLength(2);
    expect(pastedIds.includes('t1')).toBe(false);
    const pastedT1 = afterPaste?.elements.find((e) => e.id === pastedIds[0]);
    expect(pastedT1?.x).toBe(124);

    // Ungroup & test locked element delete guard (EC-04)
    useSlidesStore.getState().selectElements(['t1']);
    useSlidesStore.getState().ungroupSelectedElements();
    useSlidesStore.getState().toggleElementLock('t1');
    useSlidesStore.getState().selectElements(['t1']);
    useSlidesStore.getState().deleteSelectedElements();

    const afterDelete = useSlidesStore
      .getState()
      .slides.find((sl) => sl.id === useSlidesStore.getState().activeSlideId);
    expect(afterDelete?.elements.some((e) => e.id === 't1')).toBe(true);
  });

  it('supports up to 50-step Undo/Redo and persists/reloads decks via ProjectRepository', async () => {
    const repo = createProjectRepository({ photoDraftsBridge: null, forceMemory: true });
    configureSlidesRepository(repo);
    useSlidesStore.getState().initNewDeck('slides_persist_1');
    useSlidesStore.getState().setTitle('季度品牌回顧');

    for (let i = 0; i < MAX_HISTORY_STEPS + 5; i += 1) {
      useSlidesStore.getState().addElement(makeSampleText(`step_${i}`, 100 + i * 2, 100));
    }

    // History capped cleanly at 50 steps
    expect(useSlidesStore.getState().past).toHaveLength(MAX_HISTORY_STEPS);

    const countBeforeUndo =
      useSlidesStore.getState().slides[0].elements.length;
    useSlidesStore.getState().undo();
    expect(useSlidesStore.getState().slides[0].elements.length).toBe(countBeforeUndo - 1);

    useSlidesStore.getState().redo();
    expect(useSlidesStore.getState().slides[0].elements.length).toBe(countBeforeUndo);

    // Persist and reload cleanly
    await useSlidesStore.getState().persistNow('data:image/png;base64,thumb');
    const listed = await repo.listRecent();
    expect(listed).toHaveLength(1);
    expect(listed[0].kind).toBe('slides');
    expect(listed[0].slideCount).toBe(1);
    expect(listed[0].durationMs).toBeNull();

    useSlidesStore.getState().initNewDeck('other_deck');
    await useSlidesStore.getState().loadDeck('slides_persist_1');
    expect(useSlidesStore.getState().title).toBe('季度品牌回顧');
    expect(useSlidesStore.getState().slides[0].elements.length).toBe(countBeforeUndo);
  });
});
