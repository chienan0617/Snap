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
    label: '現代黑體',
    sample: '俐落現代',
    fontFamily: '"IBM Plex Sans", "Noto Sans TC", sans-serif',
    fontWeight: 600,
    primaryFamily: 'Noto Sans TC',
  },
  {
    id: 'serif',
    label: '雜誌明體',
    sample: '優雅書寫',
    fontFamily: '"Playfair Display", "Noto Serif TC", serif',
    fontWeight: 600,
    primaryFamily: 'Noto Serif TC',
  },
  {
    id: 'rounded',
    label: '柔和圓體',
    sample: '溫潤輕盈',
    fontFamily: '"Zen Maru Gothic", "Noto Sans TC", sans-serif',
    fontWeight: 700,
    primaryFamily: 'Zen Maru Gothic',
  },
  {
    id: 'handwriting',
    label: '文青手寫',
    sample: '手札筆韻',
    fontFamily: '"LXGW WenKai TC", "Noto Serif TC", cursive',
    fontWeight: 700,
    primaryFamily: 'LXGW WenKai TC',
  },
  {
    id: 'mono',
    label: '等寬底片',
    sample: '2026 FILM',
    fontFamily: '"JetBrains Mono", "Noto Sans TC", monospace',
    fontWeight: 500,
    primaryFamily: 'JetBrains Mono',
  },
  {
    id: 'classical-sans',
    label: '復古黑體',
    sample: '經典刊頭',
    fontFamily: '"Chocolate Classical Sans", "Noto Sans TC", sans-serif',
    fontWeight: 400,
    primaryFamily: 'Chocolate Classical Sans',
  },
  {
    id: 'classical-serif',
    label: '古典宋體',
    sample: '詩意篇章',
    fontFamily: '"Cactus Classical Serif", "Noto Serif TC", serif',
    fontWeight: 400,
    primaryFamily: 'Cactus Classical Serif',
  },
  {
    id: 'poster',
    label: '海報超粗',
    sample: 'BOLD 視覺',
    fontFamily: '"Bebas Neue", "Dela Gothic One", "Noto Sans TC", sans-serif',
    fontWeight: 400,
    primaryFamily: 'Dela Gothic One',
  },
  {
    id: 'klee',
    label: '硬筆手札',
    sample: '日常筆記',
    fontFamily: '"Klee One", "LXGW WenKai TC", cursive',
    fontWeight: 600,
    primaryFamily: 'Klee One',
  },
  {
    id: 'kiwi',
    label: '俏皮圓宋',
    sample: '輕快日系',
    fontFamily: '"Kiwi Maru", "Zen Maru Gothic", serif',
    fontWeight: 500,
    primaryFamily: 'Kiwi Maru',
  },
  {
    id: 'brush',
    label: '水墨毛筆',
    sample: '筆墨韻味',
    fontFamily: '"Yuji Syuku", "Noto Serif TC", serif',
    fontWeight: 400,
    primaryFamily: 'Yuji Syuku',
  },
  {
    id: 'pixel',
    label: '像素點陣',
    sample: 'RETRO 8BIT',
    fontFamily: '"Silkscreen", "DotGothic16", monospace',
    fontWeight: 400,
    primaryFamily: 'DotGothic16',
  },
  {
    id: 'vogue',
    label: '法式時尚',
    sample: 'Editorial',
    fontFamily: '"Cormorant Garamond", "Shippori Mincho", serif',
    fontWeight: 600,
    primaryFamily: 'Cormorant Garamond',
  },
  {
    id: 'script',
    label: '美式草寫',
    sample: 'Summer Vibe',
    fontFamily: '"Pacifico", "LXGW WenKai TC", cursive',
    fontWeight: 400,
    primaryFamily: 'Pacifico',
  },
  {
    id: 'elegant',
    label: '浪漫花體',
    sample: 'Golden Hour',
    fontFamily: '"Dancing Script", "LXGW WenKai TC", cursive',
    fontWeight: 700,
    primaryFamily: 'Dancing Script',
  },
  {
    id: 'marker',
    label: '街頭麥克',
    sample: 'STREET ART',
    fontFamily: '"Permanent Marker", "Dela Gothic One", cursive',
    fontWeight: 400,
    primaryFamily: 'Permanent Marker',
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
