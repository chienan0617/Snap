import type { StickerKind, StickerLayerState, StickerTheme } from '../types/editor';

export type StickerCategory = 'all' | 'social' | 'card' | 'interactive';

export interface StickerDefinition {
  kind: StickerKind;
  label: string;
  category: Exclude<StickerCategory, 'all'>;
  keywords: readonly string[];
  description: string;
  defaults: Omit<StickerLayerState, 'id' | 'x' | 'y' | 'scale' | 'angle' | 'visible' | 'locked'>;
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}.${m}.${d}`;
}

export const STICKER_CATEGORIES: readonly { id: StickerCategory; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'social', label: '社群標籤' },
  { id: 'card', label: '風格卡片' },
  { id: 'interactive', label: '互動視覺' },
] as const;

export const STICKER_THEMES: readonly { id: StickerTheme; label: string }[] = [
  { id: 'glass', label: '毛玻璃' },
  { id: 'light', label: '純白' },
  { id: 'dark', label: '深炭' },
  { id: 'gradient', label: '漸層' },
] as const;

export const STICKER_REGISTRY: readonly StickerDefinition[] = [
  {
    kind: 'location',
    label: '地點標籤',
    category: 'social',
    keywords: ['地點', '打卡', '位置', 'location', 'place', '台北', '座標'],
    description: '高質感打卡地標膠囊，可自由修改地名與毛玻璃風格',
    defaults: {
      kind: 'location',
      theme: 'glass',
      title: '台北 · 大安區',
      subtitle: '',
      optionB: '',
      progress: 50,
      accentColor: '#3B4558',
      coverImageSrc: null,
    },
  },
  {
    kind: 'mention',
    label: '@提及',
    category: 'social',
    keywords: ['提及', '標記', '帳號', 'mention', '@', 'tag'],
    description: '標記同行好友或品牌帳號，支援四種配色膠囊',
    defaults: {
      kind: 'mention',
      theme: 'light',
      title: '@ca.studio',
      subtitle: '',
      optionB: '',
      progress: 50,
      accentColor: '#4A5568',
      coverImageSrc: null,
    },
  },
  {
    kind: 'hashtag',
    label: '#主題標籤',
    category: 'social',
    keywords: ['標籤', '主題', 'hashtag', '#', '話題'],
    description: '聚焦貼文主題與系列企劃的標誌性標籤',
    defaults: {
      kind: 'hashtag',
      theme: 'dark',
      title: '#日常光影',
      subtitle: '',
      optionB: '',
      progress: 50,
      accentColor: '#4A5568',
      coverImageSrc: null,
    },
  },
  {
    kind: 'music',
    label: '音樂播放卡片',
    category: 'card',
    keywords: ['音樂', '歌曲', '播放器', '唱片', 'music', 'song', 'spotify'],
    description: '自訂歌名、歌手、播放進度條並可上傳專屬專輯封面',
    defaults: {
      kind: 'music',
      theme: 'glass',
      title: 'Midnight Film',
      subtitle: 'CA Studio Sessions',
      optionB: '',
      progress: 42,
      accentColor: '#3B4558',
      coverImageSrc: null,
    },
  },
  {
    kind: 'date',
    label: '日期／倒數標籤',
    category: 'card',
    keywords: ['日期', '時間', '倒數', '底片', 'date', 'countdown', 'film'],
    description: '可切換底片日期戳記或重要活動倒數標誌',
    defaults: {
      kind: 'date',
      theme: 'dark',
      title: getTodayDateString(),
      subtitle: 'TAIPEI',
      optionB: '',
      progress: 50,
      accentColor: '#B37A63',
      coverImageSrc: null,
    },
  },
  {
    kind: 'polaroid',
    label: '拍立得相框卡',
    category: 'card',
    keywords: ['拍立得', '相框', '底片', '手寫', 'polaroid', 'frame'],
    description: '經典留白拍立得視覺卡片，可上傳內圖並填寫手寫註解',
    defaults: {
      kind: 'polaroid',
      theme: 'light',
      title: '光影剛好的午後',
      subtitle: getTodayDateString(),
      optionB: '',
      progress: 50,
      accentColor: '#2D3442',
      coverImageSrc: null,
    },
  },
  {
    kind: 'poll',
    label: '票選活動卡片',
    category: 'interactive',
    keywords: ['票選', '投票', '選擇', '互動', 'poll', 'vote'],
    description: '高質感雙選項視覺投票卡，可自訂題目、選項與比例條',
    defaults: {
      kind: 'poll',
      theme: 'glass',
      title: '這組色調你更喜歡哪一張？',
      subtitle: '底片暖調',
      optionB: '冷冽都會',
      progress: 64,
      accentColor: '#5B708A',
      coverImageSrc: null,
    },
  },
  {
    kind: 'qa',
    label: '問答框卡片',
    category: 'interactive',
    keywords: ['問答', '提問', '問題', '互動', 'qa', 'question'],
    description: '經典限動問答視覺卡，自由編輯提問標題與回覆引導',
    defaults: {
      kind: 'qa',
      theme: 'glass',
      title: '想問我任何關於攝影的事',
      subtitle: '在這裡輸入你的想法…',
      optionB: '',
      progress: 50,
      accentColor: '#4A5568',
      coverImageSrc: null,
    },
  },
] as const;

export function getStickerDefinition(kind: StickerKind): StickerDefinition {
  return STICKER_REGISTRY.find((s) => s.kind === kind) ?? STICKER_REGISTRY[0];
}

export function searchStickers(query: string, category: StickerCategory): StickerDefinition[] {
  const normalized = query.trim().toLowerCase();
  return STICKER_REGISTRY.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (!normalized) return true;
    const haystack = [item.label, item.description, ...item.keywords].join(' ').toLowerCase();
    return haystack.includes(normalized);
  });
}
