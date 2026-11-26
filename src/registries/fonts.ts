export interface FontDefinition {
  id: string;
  label: string;
  sample: string;
  fontFamily: string;
  fontWeight: number;
  primaryFamily: string;
}

export const FONT_REGISTRY: readonly FontDefinition[] = [
  {
    id: 'sans',
    label: '無襯線',
    sample: '俐落現代',
    fontFamily: '"IBM Plex Sans", "Noto Sans TC", sans-serif',
    fontWeight: 600,
    primaryFamily: 'Noto Sans TC',
  },
  {
    id: 'serif',
    label: '襯線雜誌',
    sample: '優雅書寫',
    fontFamily: '"Playfair Display", "Noto Serif TC", serif',
    fontWeight: 600,
    primaryFamily: 'Noto Serif TC',
  },
  {
    id: 'rounded',
    label: '圓體柔和',
    sample: '溫潤輕盈',
    fontFamily: '"Zen Maru Gothic", "Noto Sans TC", sans-serif',
    fontWeight: 700,
    primaryFamily: 'Zen Maru Gothic',
  },
  {
    id: 'handwriting',
    label: '手寫文青',
    sample: '手札筆韻',
    fontFamily: '"LXGW WenKai TC", "Noto Serif TC", cursive',
    fontWeight: 700,
    primaryFamily: 'LXGW WenKai TC',
  },
  {
    id: 'mono',
    label: '等寬復古',
    sample: '2026 FILM',
    fontFamily: '"JetBrains Mono", "Noto Sans TC", monospace',
    fontWeight: 500,
    primaryFamily: 'JetBrains Mono',
  },
] as const;

export function getFontDefinition(id: string): FontDefinition {
  return FONT_REGISTRY.find((f) => f.id === id) ?? FONT_REGISTRY[0];
}

export async function ensureFontsLoaded(fontIds: string[]): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;

  const uniqueIds = Array.from(new Set(fontIds));
  const loadTasks = uniqueIds.map((id) => {
    const def = getFontDefinition(id);
    return document.fonts
      .load(`${def.fontWeight} 48px ${def.fontFamily}`, 'CA Studio 攝影創作')
      .catch(() => undefined);
  });

  await Promise.allSettled(loadTasks);
  await document.fonts.ready.catch(() => undefined);
}
