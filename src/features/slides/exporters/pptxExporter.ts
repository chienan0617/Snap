import type PptxGenJSType from 'pptxgenjs';
import {
  buildWatermarkSvgDataUrl,
  computeRelativeLuminance,
  computeWatermarkLayout,
  resolveWatermarkTheme,
} from '../../../constants/watermarkLogo';
import {
  createWatermarkPayload,
  encodeWatermarkMetadataTag,
  type WatermarkPayload,
} from '../../../platform/watermark';
import { resolveSlideFontByFamily } from '../constants/slideConfig';
import { sanitizeChartValues } from '../engine/chartSvgBuilder';
import { getSlideLogicalSize, getSlidePptxInches, pxToInches } from '../engine/slideGeometry';
import type {
  ChartSlideElement,
  ImageSlideElement,
  MediaSlideElement,
  Result,
  ShapeSlideElement,
  SlideDeckPayload,
  SlidePage,
  SlidesError,
  TableSlideElement,
  TextSlideElement,
} from '../types/slides.types';

export interface ParsedPptxColor {
  hex: string;
  /** PowerPoint transparency: 0 = opaque, 100 = fully transparent */
  transparency: number;
}

export interface PptxExporterOptions {
  /** Injectable constructor for deterministic unit testing */
  PptxConstructor?: new () => PptxGenJSType;
  /** Optional pre-created invisible watermark payload synchronized with exported filename */
  watermarkPayload?: WatermarkPayload;
}

export function parseCssColorForPptx(
  css: string | null | undefined,
  fallbackHex = 'FFFFFF',
): ParsedPptxColor {
  if (!css || typeof css !== 'string') {
    return { hex: fallbackHex, transparency: 0 };
  }
  const trimmed = css.trim();
  if (trimmed === 'transparent' || trimmed === 'none') {
    return { hex: fallbackHex, transparency: 100 };
  }

  // #RGB or #RRGGBB or #RRGGBBAA
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(trimmed);
  if (hexMatch) {
    const raw = hexMatch[1];
    if (raw.length === 3) {
      const expanded = raw
        .split('')
        .map((c) => c + c)
        .join('')
        .toUpperCase();
      return { hex: expanded, transparency: 0 };
    }
    if (raw.length === 6) {
      return { hex: raw.toUpperCase(), transparency: 0 };
    }
    const rgb = raw.slice(0, 6).toUpperCase();
    const alphaByte = Number.parseInt(raw.slice(6, 8), 16);
    const transparency = Math.round((1 - alphaByte / 255) * 100);
    return { hex: rgb, transparency: Math.max(0, Math.min(100, transparency)) };
  }

  // rgb(r, g, b) or rgba(r, g, b, a)
  const rgbaMatch =
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(trimmed);
  if (rgbaMatch) {
    const r = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[1]))));
    const g = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[2]))));
    const b = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[3]))));
    const a = rgbaMatch[4] !== undefined ? Math.max(0, Math.min(1, Number(rgbaMatch[4]))) : 1;
    const hex = [r, g, b]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    return { hex, transparency: Math.round((1 - a) * 100) };
  }

  return { hex: fallbackHex, transparency: 0 };
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace(/^#/, '');
  if (clean.length !== 6) return { r: 11, g: 12, b: 16 };
  return {
    r: Number.parseInt(clean.slice(0, 2), 16) || 0,
    g: Number.parseInt(clean.slice(2, 4), 16) || 0,
    b: Number.parseInt(clean.slice(4, 6), 16) || 0,
  };
}

function combineTransparency(baseTransparency: number, opacity: number): number {
  const baseAlpha = 1 - Math.max(0, Math.min(100, baseTransparency)) / 100;
  const effectiveAlpha = baseAlpha * Math.max(0, Math.min(1, opacity));
  return Math.max(0, Math.min(100, Math.round((1 - effectiveAlpha) * 100)));
}

function normalizeImageDataForPptx(src: string): string | null {
  if (!src) return null;
  // PptxGenJS accepts "image/png;base64,..." or full "data:image/...;base64,..."
  if (/^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(src)) {
    return src;
  }
  return null;
}

async function resolveImageToDataUrl(src: string): Promise<string | null> {
  const direct = normalizeImageDataForPptx(src);
  if (direct) return direct;
  if (!src || typeof fetch !== 'function' || typeof FileReader === 'undefined') {
    return null;
  }
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function addTextElementToSlide(
  slide: PptxGenJSType.Slide,
  el: TextSlideElement,
  logicalW: number,
  inchesW: number,
): void {
  const fontDef = resolveSlideFontByFamily(el.fontFamily);
  const textColor = parseCssColorForPptx(el.color, 'F4F5F7');
  const fontSizePt = Math.max(8, Math.round(el.fontSize * (inchesW / logicalW) * 72));
  const bg = el.backgroundColor ? parseCssColorForPptx(el.backgroundColor, '0B0C10') : null;

  const opts: PptxGenJSType.TextPropsOptions = {
    x: pxToInches(el.x, logicalW, inchesW),
    y: pxToInches(el.y, logicalW, inchesW),
    w: Math.max(0.2, pxToInches(el.width, logicalW, inchesW)),
    h: Math.max(0.2, pxToInches(el.height, logicalW, inchesW)),
    fontFace: fontDef.primaryFamily,
    fontSize: fontSizePt,
    bold: el.fontWeight >= 600,
    italic: el.italic,
    underline: el.underline ? { style: 'sng' } : undefined,
    align: el.align,
    valign: 'top',
    color: textColor.hex,
    transparency: combineTransparency(textColor.transparency, el.opacity),
    rotate: el.rotationDeg,
    margin: 4,
    wrap: true,
    lineSpacingMultiple: el.lineHeight,
  };

  if (bg && bg.transparency < 100) {
    opts.fill = {
      color: bg.hex,
      transparency: combineTransparency(bg.transparency, el.opacity),
    };
  }

  if (el.shadow) {
    opts.shadow = {
      type: 'outer',
      blur: 4,
      offset: 2,
      angle: 45,
      color: '000000',
      opacity: 0.45,
    };
  }

  if (el.listStyle === 'bullet') {
    const lines = el.text.split('\n');
    const runs: PptxGenJSType.TextProps[] = lines.map((line, i) => ({
      text: line,
      options: {
        bullet: true,
        breakLine: i < lines.length - 1,
      },
    }));
    slide.addText(runs, opts);
    return;
  }

  if (el.listStyle === 'numbered') {
    const lines = el.text.split('\n');
    const runs: PptxGenJSType.TextProps[] = lines.map((line, i) => ({
      text: line,
      options: {
        bullet: { type: 'number' },
        breakLine: i < lines.length - 1,
      },
    }));
    slide.addText(runs, opts);
    return;
  }

  slide.addText(el.text, opts);
}

function addShapeElementToSlide(
  slide: PptxGenJSType.Slide,
  el: ShapeSlideElement,
  logicalW: number,
  inchesW: number,
): void {
  const fill = parseCssColorForPptx(el.fillColor, 'FFFFFF');
  const stroke = parseCssColorForPptx(el.strokeColor, 'FFFFFF');
  const x = pxToInches(el.x, logicalW, inchesW);
  const y = pxToInches(el.y, logicalW, inchesW);
  const w = Math.max(0.1, pxToInches(el.width, logicalW, inchesW));
  const h = Math.max(0.05, pxToInches(el.height, logicalW, inchesW));

  let shapeName: PptxGenJSType.SHAPE_NAME = 'rect';
  if (el.shapeKind === 'rounded-rect' || el.shapeKind === 'glass-card') {
    shapeName = 'roundRect';
  } else if (el.shapeKind === 'circle') {
    shapeName = 'ellipse';
  } else if (el.shapeKind === 'line') {
    shapeName = 'line';
  } else if (el.shapeKind === 'arrow') {
    shapeName = 'rightArrow';
  }

  // Native editable translucent glass-card approximation for PowerPoint / Google Slides
  const effectiveFillTransparency =
    el.shapeKind === 'glass-card'
      ? Math.max(68, combineTransparency(fill.transparency, el.opacity))
      : combineTransparency(fill.transparency, el.opacity);

  const opts: PptxGenJSType.ShapeProps = {
    x,
    y,
    w,
    h,
    rotate: el.rotationDeg,
  };

  if (el.shapeKind !== 'line') {
    opts.fill = {
      color: fill.hex,
      transparency: effectiveFillTransparency,
    };
  }

  if (el.strokeWidth > 0 || el.shapeKind === 'line' || el.shapeKind === 'glass-card') {
    opts.line = {
      color: stroke.hex,
      width: Math.max(0.75, Number((el.strokeWidth * 0.75).toFixed(2))),
      transparency: combineTransparency(stroke.transparency, el.opacity),
    };
  }

  if (shapeName === 'roundRect' && el.borderRadius > 0) {
    const shortPx = Math.max(1, Math.min(el.width, el.height));
    opts.rectRadius = Math.max(0.02, Math.min(0.45, Number((el.borderRadius / shortPx).toFixed(3))));
  }

  slide.addShape(shapeName, opts);
}

async function addImageElementToSlide(
  slide: PptxGenJSType.Slide,
  el: ImageSlideElement,
  logicalW: number,
  inchesW: number,
): Promise<void> {
  const dataUrl = await resolveImageToDataUrl(el.src);
  if (!dataUrl) return;

  const x = pxToInches(el.x, logicalW, inchesW);
  const y = pxToInches(el.y, logicalW, inchesW);
  const w = Math.max(0.2, pxToInches(el.width, logicalW, inchesW));
  const h = Math.max(0.2, pxToInches(el.height, logicalW, inchesW));

  slide.addImage({
    data: dataUrl,
    x,
    y,
    w,
    h,
    rotate: el.rotationDeg,
    sizing: {
      type: el.fit === 'cover' ? 'cover' : 'contain',
      w,
      h,
    },
  });
}

function addTableElementToSlide(
  slide: PptxGenJSType.Slide,
  el: TableSlideElement,
  logicalW: number,
  inchesW: number,
): void {
  const headerBg = parseCssColorForPptx(el.headerBgColor, '1E2330');
  const cellBg = parseCssColorForPptx(el.cellBgColor, '12151E');
  const textColor = parseCssColorForPptx(el.textColor, 'F4F5F7');
  const borderColor = parseCssColorForPptx(el.borderColor, '2D3343');

  const safeRows = Math.max(1, el.rows);
  const safeCols = Math.max(1, el.cols);
  const tableW = Math.max(0.5, pxToInches(el.width, logicalW, inchesW));
  const tableH = Math.max(0.4, pxToInches(el.height, logicalW, inchesW));

  const tableRows: PptxGenJSType.TableRow[] = [];
  for (let r = 0; r < safeRows; r += 1) {
    const rowData = el.cells[r] ?? [];
    const isHeader = el.headerRow && r === 0;
    const rowCells: PptxGenJSType.TableCell[] = [];
    for (let c = 0; c < safeCols; c += 1) {
      rowCells.push({
        text: rowData[c] ?? '',
        options: {
          bold: isHeader,
          color: textColor.hex,
          fill: {
            color: isHeader ? headerBg.hex : cellBg.hex,
            transparency: isHeader ? headerBg.transparency : cellBg.transparency,
          },
          fontFace: 'Noto Sans TC',
          fontSize: isHeader ? 12 : 11,
          valign: 'middle',
          align: 'left',
          margin: 4,
        },
      });
    }
    tableRows.push(rowCells);
  }

  slide.addTable(tableRows, {
    x: pxToInches(el.x, logicalW, inchesW),
    y: pxToInches(el.y, logicalW, inchesW),
    w: tableW,
    h: tableH,
    colW: Array.from({ length: safeCols }, () => Number((tableW / safeCols).toFixed(3))),
    border: { type: 'solid', pt: 0.75, color: borderColor.hex },
  });
}

function addChartElementToSlide(
  slide: PptxGenJSType.Slide,
  el: ChartSlideElement,
  logicalW: number,
  inchesW: number,
): void {
  const safeValues = sanitizeChartValues(el.values);
  const safeLabels =
    el.labels.length === safeValues.length
      ? el.labels
      : safeValues.map((_, i) => el.labels[i] ?? `項目 ${i + 1}`);

  const chartColors =
    el.colors.length > 0
      ? el.colors.map((c) => parseCssColorForPptx(c, 'D4A373').hex)
      : ['D4A373', '7B9683', '9FB3C8', 'E6C29F'];

  const labelHex = parseCssColorForPptx(el.labelColor, 'C5C9D4').hex;
  const chartType: PptxGenJSType.CHART_NAME =
    el.chartKind === 'line' ? 'line' : el.chartKind === 'pie' ? 'pie' : 'bar';

  slide.addChart(
    chartType,
    [
      {
        name: el.title || '數據系列',
        labels: safeLabels.length > 0 ? safeLabels : ['A'],
        values: safeValues.length > 0 ? safeValues : [0],
      },
    ],
    {
      x: pxToInches(el.x, logicalW, inchesW),
      y: pxToInches(el.y, logicalW, inchesW),
      w: Math.max(1, pxToInches(el.width, logicalW, inchesW)),
      h: Math.max(0.8, pxToInches(el.height, logicalW, inchesW)),
      showTitle: Boolean(el.title.trim()),
      title: el.title.trim(),
      titleColor: labelHex,
      titleFontFace: 'Noto Sans TC',
      titleFontSize: 13,
      showLegend: el.showLegend,
      legendColor: labelHex,
      legendPos: 'b',
      chartColors,
      catAxisLabelColor: labelHex,
      valAxisLabelColor: labelHex,
      showPercent: el.chartKind === 'pie',
    },
  );
}

async function addMediaPlaceholderToSlide(
  slide: PptxGenJSType.Slide,
  el: MediaSlideElement,
  logicalW: number,
  inchesW: number,
): Promise<void> {
  const x = pxToInches(el.x, logicalW, inchesW);
  const y = pxToInches(el.y, logicalW, inchesW);
  const w = Math.max(0.6, pxToInches(el.width, logicalW, inchesW));
  const h = Math.max(0.4, pxToInches(el.height, logicalW, inchesW));

  // Styled editable placeholder card (plus video poster frame if available)
  slide.addShape('roundRect', {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: '151821', transparency: 12 },
    line: { color: '9FB3C8', width: 1, transparency: 40 },
  });

  if (el.type === 'video' && el.posterDataUrl) {
    const poster = await resolveImageToDataUrl(el.posterDataUrl);
    if (poster) {
      slide.addImage({
        data: poster,
        x: x + 0.08,
        y: y + 0.08,
        w: Math.max(0.2, w - 0.16),
        h: Math.max(0.2, h - 0.45),
        sizing: { type: 'contain', w: Math.max(0.2, w - 0.16), h: Math.max(0.2, h - 0.45) },
      });
    }
  }

  const label = el.type === 'video' ? `內嵌影片：${el.fileName}` : `背景音訊：${el.fileName}`;
  slide.addText(label, {
    x: x + 0.1,
    y: el.type === 'video' && el.posterDataUrl ? y + Math.max(0.1, h - 0.36) : y + h * 0.32,
    w: Math.max(0.4, w - 0.2),
    h: 0.32,
    fontFace: 'Noto Sans TC',
    fontSize: 10,
    color: 'E2E8F0',
    align: 'center',
    valign: 'middle',
  });
}

function getSlideBackgroundHex(page: SlidePage): string {
  if (page.background.kind === 'gradient' && page.background.gradientColors?.[0]) {
    return parseCssColorForPptx(page.background.gradientColors[0], '0B0C10').hex;
  }
  return parseCssColorForPptx(page.background.color, '0B0C10').hex;
}

/**
 * Exports a SlideDeckPayload AST directly into a native, editable .pptx Blob
 * using pptxgenjs (Text, Shape, Image, Table, Chart, and Speaker Notes).
 */
export async function exportDeckToPptx(
  deck: SlideDeckPayload,
  title: string,
  onProgress: (pct: number) => void,
  signal: AbortSignal,
  options: PptxExporterOptions = {},
): Promise<Result<Blob, SlidesError>> {
  if (signal.aborted) {
    return {
      ok: false,
      error: { code: 'EXPORT_ABORTED', message: '已取消 PPTX 匯出。', recoverable: true },
    };
  }

  try {
    onProgress(5);
    const PptxCtor =
      options.PptxConstructor ??
      ((await import('pptxgenjs')).default as unknown as new () => PptxGenJSType);

    if (signal.aborted) {
      return {
        ok: false,
        error: { code: 'EXPORT_ABORTED', message: '已取消 PPTX 匯出。', recoverable: true },
      };
    }

    const pptx = new PptxCtor();
    const logicalSize = getSlideLogicalSize(deck.aspectRatio);
    const inchesSize = getSlidePptxInches(deck.aspectRatio);

    pptx.defineLayout({
      name: 'CA_STUDIO_CUSTOM',
      width: inchesSize.width,
      height: inchesSize.height,
    });
    const invisibleWatermark = options.watermarkPayload ?? createWatermarkPayload('slides');
    pptx.layout = 'CA_STUDIO_CUSTOM';
    pptx.author = 'CA Studio';
    pptx.company = 'CA Studio';
    pptx.title = title.trim() || 'CA Studio 簡報';
    pptx.subject = encodeWatermarkMetadataTag(invisibleWatermark);

    const total = Math.max(1, deck.slides.length);

    for (let i = 0; i < deck.slides.length; i += 1) {
      if (signal.aborted) {
        return {
          ok: false,
          error: { code: 'EXPORT_ABORTED', message: '已取消 PPTX 匯出。', recoverable: true },
        };
      }

      const page = deck.slides[i];
      const slide = pptx.addSlide();

      // Slide background
      const bgHex = getSlideBackgroundHex(page);
      if (page.background.kind === 'image' && page.background.imageSrc) {
        const bgImg = await resolveImageToDataUrl(page.background.imageSrc);
        if (bgImg) {
          slide.background = { data: bgImg };
        } else {
          slide.background = { color: bgHex };
        }
      } else {
        slide.background = { color: bgHex };
      }

      // Render non-hidden elements in zIndex ascending order
      const visibleElements = [...page.elements]
        .filter((el) => !el.hidden)
        .sort((a, b) => a.zIndex - b.zIndex);

      for (const el of visibleElements) {
        if (el.type === 'text') {
          addTextElementToSlide(slide, el, logicalSize.width, inchesSize.width);
        } else if (el.type === 'shape') {
          addShapeElementToSlide(slide, el, logicalSize.width, inchesSize.width);
        } else if (el.type === 'image') {
          await addImageElementToSlide(slide, el, logicalSize.width, inchesSize.width);
        } else if (el.type === 'table') {
          addTableElementToSlide(slide, el, logicalSize.width, inchesSize.width);
        } else if (el.type === 'chart') {
          addChartElementToSlide(slide, el, logicalSize.width, inchesSize.width);
        } else if (el.type === 'video' || el.type === 'audio') {
          await addMediaPlaceholderToSlide(slide, el, logicalSize.width, inchesSize.width);
        }
      }

      // Optional luminance-adaptive monochrome CA corner watermark
      if (deck.watermarkEnabled) {
        const { r, g, b } = hexToRgb(bgHex);
        const lum = computeRelativeLuminance(r, g, b);
        const wmTheme = resolveWatermarkTheme(lum);
        const wmRect = computeWatermarkLayout(logicalSize.width, logicalSize.height);
        const svgUrl = buildWatermarkSvgDataUrl(wmTheme.fill);
        slide.addImage({
          data: svgUrl,
          x: pxToInches(wmRect.x, logicalSize.width, inchesSize.width),
          y: pxToInches(wmRect.y, logicalSize.width, inchesSize.width),
          w: pxToInches(wmRect.width, logicalSize.width, inchesSize.width),
          h: pxToInches(wmRect.height, logicalSize.width, inchesSize.width),
          transparency: Math.round((1 - wmTheme.opacity) * 100),
        });
      }

      if (page.speakerNotes.trim().length > 0) {
        slide.addNotes(page.speakerNotes);
      }

      onProgress(Math.round(10 + ((i + 1) / total) * 75));
    }

    if (signal.aborted) {
      return {
        ok: false,
        error: { code: 'EXPORT_ABORTED', message: '已取消 PPTX 匯出。', recoverable: true },
      };
    }

    const out = await pptx.write({ outputType: 'blob' });
    const blob =
      out instanceof Blob
        ? out
        : new Blob([out as BlobPart], {
            type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          });

    onProgress(100);
    return { ok: true, value: blob };
  } catch (err) {
    const detail = err instanceof Error ? err.message : '未知錯誤';
    return {
      ok: false,
      error: {
        code: 'PPTX_EXPORT_FAILED',
        message: `PPTX 匯出失敗（${detail}），建議改匯出高清 PDF 替代。`,
        recoverable: true,
      },
    };
  }
}
