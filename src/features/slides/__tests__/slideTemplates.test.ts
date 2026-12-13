import { describe, expect, it } from 'vitest';
import { SLIDE_LOGICAL_SIZES } from '../constants/slideConfig';
import { SLIDE_TEMPLATES } from '../constants/slideTemplates';
import type { SlideAspectRatio, SlideThemeId } from '../types/slides.types';

const RATIOS: SlideAspectRatio[] = ['16:9', '4:3', '9:16', '1:1'];
const THEMES: SlideThemeId[] = ['obsidian-glass', 'editorial-paper', 'slate-mineral'];

describe('slideTemplates', () => {
  it('provides at least 6 curated templates with fresh UUIDs on each call', () => {
    expect(SLIDE_TEMPLATES.length).toBeGreaterThanOrEqual(6);

    const first = SLIDE_TEMPLATES[0].buildPage('16:9', 'obsidian-glass');
    const second = SLIDE_TEMPLATES[0].buildPage('16:9', 'obsidian-glass');

    expect(first.id).not.toBe(second.id);
    const firstIds = new Set(first.elements.map((e) => e.id));
    for (const el of second.elements) {
      expect(firstIds.has(el.id)).toBe(false);
    }
  });

  it('keeps every element across all templates, ratios, and themes inside >= 6% safe margins', () => {
    for (const template of SLIDE_TEMPLATES) {
      for (const ratio of RATIOS) {
        const { width, height } = SLIDE_LOGICAL_SIZES[ratio];
        const minX = width * 0.06;
        const maxX = width * 0.94;
        const minY = height * 0.06;
        const maxY = height * 0.94;

        for (const theme of THEMES) {
          const page = template.buildPage(ratio, theme);
          expect(page.elements.length).toBeGreaterThan(0);

          for (const el of page.elements) {
            expect(el.x).toBeGreaterThanOrEqual(Math.floor(minX));
            expect(el.y).toBeGreaterThanOrEqual(Math.floor(minY));
            expect(el.x + el.width).toBeLessThanOrEqual(Math.ceil(maxX));
            expect(el.y + el.height).toBeLessThanOrEqual(Math.ceil(maxY));
            expect(el.width).toBeGreaterThan(0);
            expect(el.height).toBeGreaterThan(0);
          }
        }
      }
    }
  });
});
