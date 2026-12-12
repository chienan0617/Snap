import type { ToolId } from '../types/editor';

export interface ToolDefinition {
  id: ToolId;
  label: string;
  shortLabel: string;
  iconName:
    | 'Crop'
    | 'Palette'
    | 'Type'
    | 'ImagePlus'
    | 'Sticker'
    | 'LayoutGrid'
    | 'PenTool'
    | 'Sparkles'
    | 'SlidersHorizontal'
    | 'Layers';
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
    id: 'pip',
    label: '新增照片',
    shortLabel: '加圖',
    iconName: 'ImagePlus',
    shortcut: '4',
  },
  {
    id: 'sticker',
    label: '去背貼圖',
    shortLabel: '貼圖',
    iconName: 'Sticker',
    shortcut: '5',
  },
  {
    id: 'widget',
    label: '互動卡片',
    shortLabel: '卡片',
    iconName: 'LayoutGrid',
    shortcut: '6',
  },
  {
    id: 'draw',
    label: '平滑筆刷',
    shortLabel: '繪圖',
    iconName: 'PenTool',
    shortcut: '7',
  },
  {
    id: 'filter',
    label: '風格濾鏡',
    shortLabel: '濾鏡',
    iconName: 'Sparkles',
    shortcut: '8',
  },
  {
    id: 'adjust',
    label: '調整參數',
    shortLabel: '調整',
    iconName: 'SlidersHorizontal',
    shortcut: '9',
  },
  {
    id: 'layers',
    label: '圖層管理',
    shortLabel: '圖層',
    iconName: 'Layers',
    shortcut: '0',
  },
] as const;
