import type { ToolId } from '../types/editor';

export interface ToolDefinition {
  id: ToolId;
  label: string;
  shortLabel: string;
  iconName: 'Crop' | 'Palette' | 'Type' | 'Sticker' | 'PenTool' | 'SlidersHorizontal' | 'Layers';
  shortcut?: string;
}

export const TOOL_REGISTRY: readonly ToolDefinition[] = [
  {
    id: 'photo',
    label: '比例與照片',
    shortLabel: '比例',
    iconName: 'Crop',
    shortcut: '1',
  },
  {
    id: 'background',
    label: '智慧背景',
    shortLabel: '背景',
    iconName: 'Palette',
    shortcut: '2',
  },
  {
    id: 'text',
    label: '進階文字',
    shortLabel: '文字',
    iconName: 'Type',
    shortcut: '3',
  },
  {
    id: 'sticker',
    label: '貼圖與疊圖',
    shortLabel: '貼圖',
    iconName: 'Sticker',
    shortcut: '4',
  },
  {
    id: 'draw',
    label: '平滑筆刷',
    shortLabel: '繪圖',
    iconName: 'PenTool',
    shortcut: '5',
  },
  {
    id: 'filter',
    label: '濾鏡與調色',
    shortLabel: '濾鏡',
    iconName: 'SlidersHorizontal',
    shortcut: '6',
  },
  {
    id: 'layers',
    label: '圖層管理',
    shortLabel: '圖層',
    iconName: 'Layers',
    shortcut: '7',
  },
] as const;
