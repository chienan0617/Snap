import type { Phase2FeatureKey, ToolId } from '../types/editor';

export interface ToolDefinition {
  id: ToolId;
  label: string;
  shortLabel: string;
  iconName: 'Crop' | 'Palette' | 'Type' | 'SlidersHorizontal' | 'Sticker' | 'PenTool';
  status: 'active' | 'phase2';
  phase2Key?: Phase2FeatureKey;
  shortcut?: string;
}

export const TOOL_REGISTRY: readonly ToolDefinition[] = [
  {
    id: 'photo',
    label: '比例與照片',
    shortLabel: '比例',
    iconName: 'Crop',
    status: 'active',
    shortcut: '1',
  },
  {
    id: 'background',
    label: '智慧背景',
    shortLabel: '背景',
    iconName: 'Palette',
    status: 'active',
    shortcut: '2',
  },
  {
    id: 'text',
    label: '進階文字',
    shortLabel: '文字',
    iconName: 'Type',
    status: 'active',
    shortcut: '3',
  },
  {
    id: 'filter',
    label: '風格濾鏡',
    shortLabel: '濾鏡',
    iconName: 'SlidersHorizontal',
    status: 'active',
    shortcut: '4',
  },
  {
    id: 'sticker',
    label: '風格貼圖',
    shortLabel: '貼圖',
    iconName: 'Sticker',
    status: 'phase2',
    phase2Key: 'sticker',
  },
  {
    id: 'draw',
    label: '平滑筆刷',
    shortLabel: '繪圖',
    iconName: 'PenTool',
    status: 'phase2',
    phase2Key: 'draw',
  },
] as const;
