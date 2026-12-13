import {
  DEFAULT_ELEMENT_ANIMATION,
  SLIDE_FONTS,
  SLIDE_LOGICAL_SIZES,
  SLIDE_THEMES,
  type SlideThemePalette,
} from './slideConfig';
import type {
  ChartSlideElement,
  ShapeSlideElement,
  SlideAspectRatio,
  SlideElement,
  SlidePage,
  SlideThemeId,
  TableSlideElement,
  TextSlideElement,
} from '../types/slides.types';

export interface SlideTemplateSpec {
  id: string;
  nameZh: string;
  category: string;
  summaryZh: string;
  buildPage: (ratio: SlideAspectRatio, themeId?: SlideThemeId) => SlidePage;
}

let idCounter = 0;

function makeId(prefix: string): string {
  idCounter += 1;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

const SANS_FONT = SLIDE_FONTS[0];
const SERIF_FONT = SLIDE_FONTS[1] ?? SLIDE_FONTS[0];
const MONO_FONT = SLIDE_FONTS[4] ?? SLIDE_FONTS[0];

function getSafeBox(ratio: SlideAspectRatio): {
  w: number;
  h: number;
  padX: number;
  padY: number;
  innerW: number;
  innerH: number;
  isPortrait: boolean;
  isSquare: boolean;
} {
  const { width: w, height: h } = SLIDE_LOGICAL_SIZES[ratio];
  // Strict >= 6.5% safe margin on every edge
  const padX = Math.round(w * 0.075);
  const padY = Math.round(h * 0.08);
  return {
    w,
    h,
    padX,
    padY,
    innerW: w - padX * 2,
    innerH: h - padY * 2,
    isPortrait: h > w,
    isSquare: w === h,
  };
}

function makeText(
  partial: Omit<TextSlideElement, 'id' | 'type' | 'groupId' | 'rotationDeg' | 'opacity' | 'locked' | 'hidden' | 'animation'> & {
    order?: number;
    animType?: TextSlideElement['animation']['type'];
  },
): TextSlideElement {
  const { order = 0, animType = 'none', ...rest } = partial;
  return {
    id: makeId('el_txt'),
    type: 'text',
    groupId: null,
    rotationDeg: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    animation: {
      ...DEFAULT_ELEMENT_ANIMATION,
      type: animType,
      order,
      delayMs: order * 120,
    },
    ...rest,
  };
}

function makeShape(
  partial: Omit<ShapeSlideElement, 'id' | 'type' | 'groupId' | 'rotationDeg' | 'opacity' | 'locked' | 'hidden' | 'animation'> & {
    order?: number;
    animType?: ShapeSlideElement['animation']['type'];
    opacity?: number;
  },
): ShapeSlideElement {
  const { order = 0, animType = 'none', opacity = 1, ...rest } = partial;
  return {
    id: makeId('el_shp'),
    type: 'shape',
    groupId: null,
    rotationDeg: 0,
    opacity,
    locked: false,
    hidden: false,
    animation: {
      ...DEFAULT_ELEMENT_ANIMATION,
      type: animType,
      order,
      delayMs: order * 120,
    },
    ...rest,
  };
}

function makeChart(
  partial: Omit<ChartSlideElement, 'id' | 'type' | 'groupId' | 'rotationDeg' | 'opacity' | 'locked' | 'hidden' | 'animation'>,
): ChartSlideElement {
  return {
    id: makeId('el_cht'),
    type: 'chart',
    groupId: null,
    rotationDeg: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    animation: { ...DEFAULT_ELEMENT_ANIMATION, type: 'rise', order: 2, delayMs: 240 },
    ...partial,
  };
}

function makeTable(
  partial: Omit<TableSlideElement, 'id' | 'type' | 'groupId' | 'rotationDeg' | 'opacity' | 'locked' | 'hidden' | 'animation'>,
): TableSlideElement {
  return {
    id: makeId('el_tbl'),
    type: 'table',
    groupId: null,
    rotationDeg: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    animation: { ...DEFAULT_ELEMENT_ANIMATION, type: 'fade-in', order: 2, delayMs: 200 },
    ...partial,
  };
}

function resolveTheme(themeId: SlideThemeId = 'obsidian-glass'): SlideThemePalette {
  return SLIDE_THEMES[themeId] ?? SLIDE_THEMES['obsidian-glass'];
}

function makeBackground(theme: SlideThemePalette): SlidePage['background'] {
  return {
    kind: 'gradient',
    color: theme.bgSolid,
    gradientCss: theme.bgGradientCss,
    gradientColors: [theme.bgGradientColors[0], theme.bgGradientColors[1]],
  };
}

function buildCoverSlide(ratio: SlideAspectRatio, themeId?: SlideThemeId): SlidePage {
  const theme = resolveTheme(themeId);
  const box = getSafeBox(ratio);
  const scale = Math.min(box.w / 1920, box.h / 1080);

  const cardX = box.padX;
  const cardY = box.isPortrait ? Math.round(box.padY + box.innerH * 0.14) : Math.round(box.padY + box.innerH * 0.08);
  const cardW = box.innerW;
  const cardH = box.isPortrait ? Math.round(box.innerH * 0.72) : Math.round(box.innerH * 0.84);

  const padInnerX = Math.round(cardW * 0.07);
  const padInnerY = Math.round(cardH * 0.12);
  const contentW = cardW - padInnerX * 2;

  const elements: SlideElement[] = [
    makeShape({
      name: '主毛玻璃框',
      shapeKind: 'glass-card',
      x: cardX,
      y: cardY,
      width: cardW,
      height: cardH,
      fillColor: theme.glassFill,
      strokeColor: theme.glassBorder,
      strokeWidth: 2,
      borderRadius: Math.round(32 * Math.max(0.75, scale)),
      glassBlurPx: 24,
      zIndex: 1,
    }),
    makeShape({
      name: '主題細線',
      shapeKind: 'line',
      x: cardX + padInnerX,
      y: cardY + padInnerY,
      width: Math.round(Math.min(180, contentW * 0.22)),
      height: 8,
      fillColor: theme.accentPrimary,
      strokeColor: theme.accentPrimary,
      strokeWidth: 4,
      borderRadius: 4,
      zIndex: 2,
    }),
    makeText({
      name: '主標題',
      text: '2026 品牌創作提案',
      fontId: SERIF_FONT.id,
      fontFamily: SERIF_FONT.fontFamily,
      fontSize: Math.round(Math.max(48, 86 * scale)),
      fontWeight: 700,
      italic: false,
      underline: false,
      align: 'left',
      color: theme.inkPrimary,
      backgroundColor: null,
      lineHeight: 1.18,
      shadow: false,
      x: cardX + padInnerX,
      y: cardY + padInnerY + Math.round(40 * Math.max(0.75, scale)),
      width: contentW,
      height: Math.round(cardH * 0.36),
      zIndex: 3,
      order: 0,
      animType: 'rise',
    }),
    makeText({
      name: '副標題說明',
      text: '整合影像調色、動態敘事與視覺簡報，打造一致而克制的現代作品集。',
      fontId: SANS_FONT.id,
      fontFamily: SANS_FONT.fontFamily,
      fontSize: Math.round(Math.max(22, 32 * scale)),
      fontWeight: 400,
      italic: false,
      underline: false,
      align: 'left',
      color: theme.inkSecondary,
      backgroundColor: null,
      lineHeight: 1.5,
      shadow: false,
      x: cardX + padInnerX,
      y: cardY + Math.round(cardH * 0.52),
      width: Math.round(contentW * (box.isPortrait ? 1 : 0.78)),
      height: Math.round(cardH * 0.22),
      zIndex: 4,
      order: 1,
      animType: 'fade-in',
    }),
    makeText({
      name: '講者與日期',
      text: 'CA Studio  ·  2026 / 12',
      fontId: MONO_FONT.id,
      fontFamily: MONO_FONT.fontFamily,
      fontSize: Math.round(Math.max(16, 22 * scale)),
      fontWeight: 600,
      italic: false,
      underline: false,
      align: 'left',
      color: theme.accentPrimary,
      backgroundColor: null,
      lineHeight: 1.3,
      shadow: false,
      x: cardX + padInnerX,
      y: cardY + cardH - padInnerY - Math.round(44 * Math.max(0.75, scale)),
      width: contentW,
      height: Math.round(44 * Math.max(0.75, scale)),
      zIndex: 5,
      order: 2,
      animType: 'fade-in',
    }),
  ];

  return {
    id: makeId('slide'),
    background: makeBackground(theme),
    elements,
    transition: 'fade',
    speakerNotes: '開場簡介本次提案背景、目標受眾與核心視覺方向。',
  };
}

function buildAgendaSlide(ratio: SlideAspectRatio, themeId?: SlideThemeId): SlidePage {
  const theme = resolveTheme(themeId);
  const box = getSafeBox(ratio);
  const scale = Math.min(box.w / 1920, box.h / 1080);

  const headerH = Math.round(box.innerH * 0.16);
  const contentTop = box.padY + headerH + Math.round(box.innerH * 0.05);
  const contentH = box.innerH - headerH - Math.round(box.innerH * 0.05);

  const items = [
    { num: '01', title: '市場觀察與定位', desc: '盤點受眾痛點、核心價值與視覺差異化切入點。' },
    { num: '02', title: '系統設計語言', desc: '建立字體階層、材質規則與跨媒介色彩規範。' },
    { num: '03', title: '執行時程與指標', desc: '列出關鍵里程碑、成效衡量方式與交付項目。' },
  ];

  const elements: SlideElement[] = [
    makeText({
      name: '目錄標題',
      text: '今日簡報議程',
      fontId: SANS_FONT.id,
      fontFamily: SANS_FONT.fontFamily,
      fontSize: Math.round(Math.max(38, 60 * scale)),
      fontWeight: 700,
      italic: false,
      underline: false,
      align: 'left',
      color: theme.inkPrimary,
      backgroundColor: null,
      lineHeight: 1.2,
      shadow: false,
      x: box.padX,
      y: box.padY,
      width: box.innerW,
      height: headerH,
      zIndex: 1,
      order: 0,
      animType: 'fade-in',
    }),
  ];

  const gap = Math.round((box.isPortrait ? contentH : box.innerW) * 0.035);
  items.forEach((item, idx) => {
    const cardX = box.isPortrait
      ? box.padX
      : Math.round(box.padX + idx * ((box.innerW - gap * 2) / 3 + gap));
    const cardY = box.isPortrait
      ? Math.round(contentTop + idx * ((contentH - gap * 2) / 3 + gap))
      : contentTop;
    const cardW = box.isPortrait ? box.innerW : Math.round((box.innerW - gap * 2) / 3);
    const cardH = box.isPortrait ? Math.round((contentH - gap * 2) / 3) : contentH;
    const pad = Math.round(Math.min(cardW, cardH) * 0.09);

    elements.push(
      makeShape({
        name: `議程卡 ${idx + 1}`,
        shapeKind: 'glass-card',
        x: cardX,
        y: cardY,
        width: cardW,
        height: cardH,
        fillColor: theme.glassFill,
        strokeColor: theme.glassBorder,
        strokeWidth: 2,
        borderRadius: 24,
        glassBlurPx: 20,
        zIndex: 2 + idx * 3,
        order: idx + 1,
        animType: 'rise',
      }),
      makeText({
        name: `編號 ${item.num}`,
        text: item.num,
        fontId: MONO_FONT.id,
        fontFamily: MONO_FONT.fontFamily,
        fontSize: Math.round(Math.max(24, 38 * scale)),
        fontWeight: 700,
        italic: false,
        underline: false,
        align: 'left',
        color: theme.chartPalette[idx % theme.chartPalette.length],
        backgroundColor: null,
        lineHeight: 1.1,
        shadow: false,
        x: cardX + pad,
        y: cardY + pad,
        width: cardW - pad * 2,
        height: Math.round(cardH * 0.2),
        zIndex: 3 + idx * 3,
        order: idx + 1,
        animType: 'rise',
      }),
      makeText({
        name: item.title,
        text: `${item.title}\n${item.desc}`,
        fontId: SANS_FONT.id,
        fontFamily: SANS_FONT.fontFamily,
        fontSize: Math.round(Math.max(20, 28 * scale)),
        fontWeight: 600,
        italic: false,
        underline: false,
        align: 'left',
        color: theme.inkPrimary,
        backgroundColor: null,
        lineHeight: 1.5,
        shadow: false,
        x: cardX + pad,
        y: cardY + Math.round(cardH * 0.34),
        width: cardW - pad * 2,
        height: Math.round(cardH * 0.56),
        zIndex: 4 + idx * 3,
        order: idx + 1,
        animType: 'rise',
      }),
    );
  });

  return {
    id: makeId('slide'),
    background: makeBackground(theme),
    elements,
    transition: 'slide-left',
    speakerNotes: '快速帶過三個章節的脈絡與預計討論時間。',
  };
}

function buildComparisonSlide(ratio: SlideAspectRatio, themeId?: SlideThemeId): SlidePage {
  const theme = resolveTheme(themeId);
  const box = getSafeBox(ratio);
  const scale = Math.min(box.w / 1920, box.h / 1080);

  const headerH = Math.round(box.innerH * 0.15);
  const bodyTop = box.padY + headerH + Math.round(box.innerH * 0.04);
  const bodyH = box.innerH - headerH - Math.round(box.innerH * 0.04);
  const gap = Math.round((box.isPortrait ? bodyH : box.innerW) * 0.04);

  const col1: { x: number; y: number; w: number; h: number } = box.isPortrait
    ? { x: box.padX, y: bodyTop, w: box.innerW, h: Math.round((bodyH - gap) / 2) }
    : { x: box.padX, y: bodyTop, w: Math.round((box.innerW - gap) / 2), h: bodyH };

  const col2: { x: number; y: number; w: number; h: number } = box.isPortrait
    ? { x: box.padX, y: bodyTop + col1.h + gap, w: box.innerW, h: Math.round((bodyH - gap) / 2) }
    : { x: box.padX + col1.w + gap, y: bodyTop, w: Math.round((box.innerW - gap) / 2), h: bodyH };

  const pad1 = Math.round(Math.min(col1.w, col1.h) * 0.08);

  const elements: SlideElement[] = [
    makeText({
      name: '雙欄標題',
      text: '方案對比與核心取捨',
      fontId: SANS_FONT.id,
      fontFamily: SANS_FONT.fontFamily,
      fontSize: Math.round(Math.max(36, 56 * scale)),
      fontWeight: 700,
      italic: false,
      underline: false,
      align: 'left',
      color: theme.inkPrimary,
      backgroundColor: null,
      lineHeight: 1.2,
      shadow: false,
      x: box.padX,
      y: box.padY,
      width: box.innerW,
      height: headerH,
      zIndex: 1,
    }),
    makeShape({
      name: '左欄卡片',
      shapeKind: 'glass-card',
      x: col1.x,
      y: col1.y,
      width: col1.w,
      height: col1.h,
      fillColor: theme.glassFill,
      strokeColor: theme.glassBorder,
      strokeWidth: 2,
      borderRadius: 24,
      glassBlurPx: 20,
      zIndex: 2,
      order: 1,
      animType: 'slide-in',
    }),
    makeText({
      name: '左欄標題',
      text: '現行流程',
      fontId: SANS_FONT.id,
      fontFamily: SANS_FONT.fontFamily,
      fontSize: Math.round(Math.max(24, 34 * scale)),
      fontWeight: 700,
      italic: false,
      underline: false,
      align: 'left',
      color: theme.accentTertiary,
      backgroundColor: null,
      lineHeight: 1.25,
      shadow: false,
      x: col1.x + pad1,
      y: col1.y + pad1,
      width: col1.w - pad1 * 2,
      height: Math.round(col1.h * 0.16),
      zIndex: 3,
      order: 1,
      animType: 'slide-in',
    }),
    makeText({
      name: '左欄重點',
      text: '圖片、影片與簡報分散在不同軟體\n素材反覆匯出與轉檔消耗時間\n跨裝置預覽排版容易跑版',
      fontId: SANS_FONT.id,
      fontFamily: SANS_FONT.fontFamily,
      fontSize: Math.round(Math.max(19, 26 * scale)),
      fontWeight: 400,
      italic: false,
      underline: false,
      align: 'left',
      listStyle: 'bullet',
      color: theme.inkSecondary,
      backgroundColor: null,
      lineHeight: 1.65,
      shadow: false,
      x: col1.x + pad1,
      y: col1.y + Math.round(col1.h * 0.28),
      width: col1.w - pad1 * 2,
      height: Math.round(col1.h * 0.62),
      zIndex: 4,
      order: 1,
      animType: 'slide-in',
    }),
    makeShape({
      name: '右欄卡片',
      shapeKind: 'glass-card',
      x: col2.x,
      y: col2.y,
      width: col2.w,
      height: col2.h,
      fillColor: theme.glassFill,
      strokeColor: theme.accentPrimary,
      strokeWidth: 2,
      borderRadius: 24,
      glassBlurPx: 20,
      zIndex: 5,
      order: 2,
      animType: 'slide-in',
    }),
    makeText({
      name: '右欄標題',
      text: 'CA Studio 整合方案',
      fontId: SANS_FONT.id,
      fontFamily: SANS_FONT.fontFamily,
      fontSize: Math.round(Math.max(24, 34 * scale)),
      fontWeight: 700,
      italic: false,
      underline: false,
      align: 'left',
      color: theme.accentPrimary,
      backgroundColor: null,
      lineHeight: 1.25,
      shadow: false,
      x: col2.x + pad1,
      y: col2.y + pad1,
      width: col2.w - pad1 * 2,
      height: Math.round(col2.h * 0.16),
      zIndex: 6,
      order: 2,
      animType: 'slide-in',
    }),
    makeText({
      name: '右欄重點',
      text: '去背貼圖、修圖與配樂零複製跨區插入\n純前端一鍵匯出可編輯 PPTX 與高清 PDF\n邏輯座標系統確保桌機與手機一致精準',
      fontId: SANS_FONT.id,
      fontFamily: SANS_FONT.fontFamily,
      fontSize: Math.round(Math.max(19, 26 * scale)),
      fontWeight: 400,
      italic: false,
      underline: false,
      align: 'left',
      listStyle: 'bullet',
      color: theme.inkPrimary,
      backgroundColor: null,
      lineHeight: 1.65,
      shadow: false,
      x: col2.x + pad1,
      y: col2.y + Math.round(col2.h * 0.28),
      width: col2.w - pad1 * 2,
      height: Math.round(col2.h * 0.62),
      zIndex: 7,
      order: 2,
      animType: 'slide-in',
    }),
  ];

  return {
    id: makeId('slide'),
    background: makeBackground(theme),
    elements,
    transition: 'fade',
    speakerNotes: '對比導入前後在創作效率與檔案交付上最顯著的三個差異。',
  };
}

function buildDataChartSlide(ratio: SlideAspectRatio, themeId?: SlideThemeId): SlidePage {
  const theme = resolveTheme(themeId);
  const box = getSafeBox(ratio);
  const scale = Math.min(box.w / 1920, box.h / 1080);

  const headerH = Math.round(box.innerH * 0.15);
  const bodyTop = box.padY + headerH + Math.round(box.innerH * 0.04);
  const bodyH = box.innerH - headerH - Math.round(box.innerH * 0.04);
  const gap = Math.round((box.isPortrait ? bodyH : box.innerW) * 0.04);

  const summaryBox = box.isPortrait
    ? { x: box.padX, y: bodyTop, w: box.innerW, h: Math.round(bodyH * 0.34) }
    : { x: box.padX, y: bodyTop, w: Math.round(box.innerW * 0.36), h: bodyH };

  const chartBox = box.isPortrait
    ? { x: box.padX, y: bodyTop + summaryBox.h + gap, w: box.innerW, h: bodyH - summaryBox.h - gap }
    : { x: box.padX + summaryBox.w + gap, y: bodyTop, w: box.innerW - summaryBox.w - gap, h: bodyH };

  const pad = Math.round(Math.min(summaryBox.w, summaryBox.h) * 0.09);

  const elements: SlideElement[] = [
    makeText({
      name: '圖表頁標題',
      text: '季度成長關鍵數據',
      fontId: SANS_FONT.id,
      fontFamily: SANS_FONT.fontFamily,
      fontSize: Math.round(Math.max(36, 56 * scale)),
      fontWeight: 700,
      italic: false,
      underline: false,
      align: 'left',
      color: theme.inkPrimary,
      backgroundColor: null,
      lineHeight: 1.2,
      shadow: false,
      x: box.padX,
      y: box.padY,
      width: box.innerW,
      height: headerH,
      zIndex: 1,
    }),
    makeShape({
      name: '摘要毛玻璃卡',
      shapeKind: 'glass-card',
      x: summaryBox.x,
      y: summaryBox.y,
      width: summaryBox.w,
      height: summaryBox.h,
      fillColor: theme.glassFill,
      strokeColor: theme.glassBorder,
      strokeWidth: 2,
      borderRadius: 24,
      glassBlurPx: 20,
      zIndex: 2,
      order: 1,
      animType: 'fade-in',
    }),
    makeText({
      name: '數據摘要',
      text: '+42% 年度成長\n\n第四季創下全年最高作品輸出量，跨模式素材複用顯著縮短製作週期。',
      fontId: SANS_FONT.id,
      fontFamily: SANS_FONT.fontFamily,
      fontSize: Math.round(Math.max(20, 28 * scale)),
      fontWeight: 600,
      italic: false,
      underline: false,
      align: 'left',
      color: theme.inkPrimary,
      backgroundColor: null,
      lineHeight: 1.5,
      shadow: false,
      x: summaryBox.x + pad,
      y: summaryBox.y + pad,
      width: summaryBox.w - pad * 2,
      height: summaryBox.h - pad * 2,
      zIndex: 3,
      order: 1,
      animType: 'fade-in',
    }),
    makeShape({
      name: '圖表容器底卡',
      shapeKind: 'glass-card',
      x: chartBox.x,
      y: chartBox.y,
      width: chartBox.w,
      height: chartBox.h,
      fillColor: theme.glassFill,
      strokeColor: theme.glassBorder,
      strokeWidth: 2,
      borderRadius: 24,
      glassBlurPx: 20,
      zIndex: 4,
    }),
    makeChart({
      name: '季度柱狀圖',
      chartKind: 'bar',
      title: '各季專案完成量（件）',
      labels: ['Q1', 'Q2', 'Q3', 'Q4'],
      values: [38, 54, 72, 96],
      colors: [...theme.chartPalette],
      showLegend: false,
      labelColor: theme.inkSecondary,
      x: chartBox.x + Math.round(chartBox.w * 0.04),
      y: chartBox.y + Math.round(chartBox.h * 0.06),
      width: Math.round(chartBox.w * 0.92),
      height: Math.round(chartBox.h * 0.88),
      zIndex: 5,
    }),
  ];

  return {
    id: makeId('slide'),
    background: makeBackground(theme),
    elements,
    transition: 'fade',
    speakerNotes: '強調 Q3 至 Q4 的加速趨勢，說明背後的關鍵推動因素。',
  };
}

function buildVisualShowcaseSlide(ratio: SlideAspectRatio, themeId?: SlideThemeId): SlidePage {
  const theme = resolveTheme(themeId);
  const box = getSafeBox(ratio);
  const scale = Math.min(box.w / 1920, box.h / 1080);

  const gap = Math.round((box.isPortrait ? box.innerH : box.innerW) * 0.045);

  const mediaFrame = box.isPortrait
    ? { x: box.padX, y: box.padY, w: box.innerW, h: Math.round(box.innerH * 0.48) }
    : { x: box.padX, y: box.padY, w: Math.round(box.innerW * 0.56), h: box.innerH };

  const infoFrame = box.isPortrait
    ? { x: box.padX, y: box.padY + mediaFrame.h + gap, w: box.innerW, h: box.innerH - mediaFrame.h - gap }
    : { x: box.padX + mediaFrame.w + gap, y: box.padY, w: box.innerW - mediaFrame.w - gap, h: box.innerH };

  const elements: SlideElement[] = [
    makeShape({
      name: '視覺展示框',
      shapeKind: 'glass-card',
      x: mediaFrame.x,
      y: mediaFrame.y,
      width: mediaFrame.w,
      height: mediaFrame.h,
      fillColor: theme.surfaceFill,
      strokeColor: theme.glassBorder,
      strokeWidth: 2,
      borderRadius: 28,
      glassBlurPx: 18,
      zIndex: 1,
    }),
    makeText({
      name: '視覺置換提示',
      text: '點擊左側「Studio 素材庫」\n插入去背貼圖、修圖成品或影片片段',
      fontId: SANS_FONT.id,
      fontFamily: SANS_FONT.fontFamily,
      fontSize: Math.round(Math.max(18, 26 * scale)),
      fontWeight: 600,
      italic: false,
      underline: false,
      align: 'center',
      color: theme.inkMuted,
      backgroundColor: null,
      lineHeight: 1.5,
      shadow: false,
      x: mediaFrame.x + Math.round(mediaFrame.w * 0.1),
      y: mediaFrame.y + Math.round(mediaFrame.h * 0.4),
      width: Math.round(mediaFrame.w * 0.8),
      height: Math.round(mediaFrame.h * 0.24),
      zIndex: 2,
    }),
    makeText({
      name: '作品展示標題',
      text: '核心作品亮點展示',
      fontId: SERIF_FONT.id,
      fontFamily: SERIF_FONT.fontFamily,
      fontSize: Math.round(Math.max(32, 50 * scale)),
      fontWeight: 700,
      italic: false,
      underline: false,
      align: 'left',
      color: theme.inkPrimary,
      backgroundColor: null,
      lineHeight: 1.22,
      shadow: false,
      x: infoFrame.x,
      y: infoFrame.y + Math.round(infoFrame.h * 0.04),
      width: infoFrame.w,
      height: Math.round(infoFrame.h * 0.22),
      zIndex: 3,
      order: 1,
      animType: 'rise',
    }),
    makeText({
      name: '作品解說',
      text: '將攝影作品、AI 去背主體與簡潔數據表並置，讓簡報焦點自然凝聚在視覺主體本身。',
      fontId: SANS_FONT.id,
      fontFamily: SANS_FONT.fontFamily,
      fontSize: Math.round(Math.max(18, 25 * scale)),
      fontWeight: 400,
      italic: false,
      underline: false,
      align: 'left',
      color: theme.inkSecondary,
      backgroundColor: null,
      lineHeight: 1.55,
      shadow: false,
      x: infoFrame.x,
      y: infoFrame.y + Math.round(infoFrame.h * 0.28),
      width: infoFrame.w,
      height: Math.round(infoFrame.h * 0.26),
      zIndex: 4,
      order: 2,
      animType: 'fade-in',
    }),
    makeTable({
      name: '規格摘要表',
      rows: 3,
      cols: 2,
      cells: [
        ['項目', '規格'],
        ['畫布比例', ratio],
        ['輸出格式', 'PPTX / PDF / PNG'],
      ],
      headerRow: true,
      headerBgColor: theme.tableHeaderBg,
      cellBgColor: theme.tableCellBg,
      textColor: theme.inkPrimary,
      borderColor: theme.tableBorder,
      x: infoFrame.x,
      y: infoFrame.y + Math.round(infoFrame.h * 0.58),
      width: infoFrame.w,
      height: Math.round(infoFrame.h * 0.36),
      zIndex: 5,
    }),
  ];

  return {
    id: makeId('slide'),
    background: makeBackground(theme),
    elements,
    transition: 'zoom',
    speakerNotes: '示範重點視覺畫面，並透過右側規格表補充關鍵交付細節。',
  };
}

function buildClosingSlide(ratio: SlideAspectRatio, themeId?: SlideThemeId): SlidePage {
  const theme = resolveTheme(themeId);
  const box = getSafeBox(ratio);
  const scale = Math.min(box.w / 1920, box.h / 1080);

  const panelW = Math.round(box.innerW * (box.isPortrait ? 1 : 0.82));
  const panelH = Math.round(box.innerH * (box.isPortrait ? 0.56 : 0.68));
  const panelX = Math.round((box.w - panelW) / 2);
  const panelY = Math.round((box.h - panelH) / 2);

  const elements: SlideElement[] = [
    makeShape({
      name: '結尾毛玻璃卡',
      shapeKind: 'glass-card',
      x: panelX,
      y: panelY,
      width: panelW,
      height: panelH,
      fillColor: theme.glassFill,
      strokeColor: theme.glassBorder,
      strokeWidth: 2,
      borderRadius: 32,
      glassBlurPx: 24,
      zIndex: 1,
    }),
    makeText({
      name: '感謝主標',
      text: '感謝聆聽',
      fontId: SERIF_FONT.id,
      fontFamily: SERIF_FONT.fontFamily,
      fontSize: Math.round(Math.max(48, 84 * scale)),
      fontWeight: 700,
      italic: false,
      underline: false,
      align: 'center',
      color: theme.inkPrimary,
      backgroundColor: null,
      lineHeight: 1.2,
      shadow: false,
      x: panelX + Math.round(panelW * 0.08),
      y: panelY + Math.round(panelH * 0.24),
      width: Math.round(panelW * 0.84),
      height: Math.round(panelH * 0.26),
      zIndex: 2,
      order: 0,
      animType: 'pop',
    }),
    makeText({
      name: '副標與問答',
      text: '歡迎提出問題與討論方向',
      fontId: SANS_FONT.id,
      fontFamily: SANS_FONT.fontFamily,
      fontSize: Math.round(Math.max(20, 30 * scale)),
      fontWeight: 400,
      italic: false,
      underline: false,
      align: 'center',
      color: theme.inkSecondary,
      backgroundColor: null,
      lineHeight: 1.45,
      shadow: false,
      x: panelX + Math.round(panelW * 0.1),
      y: panelY + Math.round(panelH * 0.54),
      width: Math.round(panelW * 0.8),
      height: Math.round(panelH * 0.16),
      zIndex: 3,
      order: 1,
      animType: 'fade-in',
    }),
    makeText({
      name: '聯絡資訊',
      text: 'CA Studio · contact@ca-studio.example',
      fontId: MONO_FONT.id,
      fontFamily: MONO_FONT.fontFamily,
      fontSize: Math.round(Math.max(15, 22 * scale)),
      fontWeight: 600,
      italic: false,
      underline: false,
      align: 'center',
      color: theme.accentPrimary,
      backgroundColor: null,
      lineHeight: 1.3,
      shadow: false,
      x: panelX + Math.round(panelW * 0.1),
      y: panelY + Math.round(panelH * 0.74),
      width: Math.round(panelW * 0.8),
      height: Math.round(panelH * 0.12),
      zIndex: 4,
      order: 2,
      animType: 'fade-in',
    }),
  ];

  return {
    id: makeId('slide'),
    background: makeBackground(theme),
    elements,
    transition: 'fade',
    speakerNotes: '總結本次簡報重點，開啟現場 Q&A 與後續聯絡安排。',
  };
}

export const SLIDE_TEMPLATES: ReadonlyArray<SlideTemplateSpec> = [
  {
    id: 'cover',
    nameZh: '封面頁',
    category: '開場',
    summaryZh: '毛玻璃主卡片搭配大標題與日期署名',
    buildPage: buildCoverSlide,
  },
  {
    id: 'agenda',
    nameZh: '章節目錄',
    category: '結構',
    summaryZh: '三段編號卡片清晰列出簡報脈絡',
    buildPage: buildAgendaSlide,
  },
  {
    id: 'comparison',
    nameZh: '雙欄對比',
    category: '分析',
    summaryZh: '左右對照雙毛玻璃卡片與項目清單',
    buildPage: buildComparisonSlide,
  },
  {
    id: 'data-chart',
    nameZh: '數據圖表',
    category: '數據',
    summaryZh: '重點摘要搭配可編輯原生 SVG 柱狀圖',
    buildPage: buildDataChartSlide,
  },
  {
    id: 'visual-showcase',
    nameZh: '圖片展示',
    category: '視覺',
    summaryZh: '視覺主框搭配解說與可編輯規格表格',
    buildPage: buildVisualShowcaseSlide,
  },
  {
    id: 'closing',
    nameZh: '結尾頁',
    category: '收尾',
    summaryZh: '置中大字結尾與聯絡資訊卡片',
    buildPage: buildClosingSlide,
  },
] as const;

export function buildBlankSlide(
  ratio: SlideAspectRatio,
  themeId: SlideThemeId = 'obsidian-glass',
): SlidePage {
  const theme = resolveTheme(themeId);
  void ratio;
  return {
    id: makeId('slide'),
    background: makeBackground(theme),
    elements: [],
    transition: 'none',
    speakerNotes: '',
  };
}
