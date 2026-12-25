import type { ThemeId } from '../types/models';

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  bg: string;
  bgRgb: string;
  surface: string;
  text: string;
  mutedText: string;
  border: string;
  accent: string;
  isDark: boolean;
}

export const THEMES: Record<ThemeId, ThemeDefinition> = {
  light: {
    id: 'light',
    name: '純白日間',
    bg: '#FFFFFF',
    bgRgb: '255, 255, 255',
    surface: '#F6F8FA',
    text: '#1F2328',
    mutedText: '#656D76',
    border: '#D0D7DE',
    accent: '#2563EB',
    isDark: false,
  },
  cream: {
    id: 'cream',
    name: '紙間奶白',
    bg: '#F8F5F0',
    bgRgb: '248, 245, 240',
    surface: '#F1ECE3',
    text: '#2C2825',
    mutedText: '#6F665D',
    border: '#DDD5C8',
    accent: '#9A6324',
    isDark: false,
  },
  warm: {
    id: 'warm',
    name: '米黃護眼',
    bg: '#F4ECD8',
    bgRgb: '244, 236, 216',
    surface: '#ECE1C7',
    text: '#3B3126',
    mutedText: '#786854',
    border: '#D8C9AA',
    accent: '#A15C1C',
    isDark: false,
  },
  parchment: {
    id: 'parchment',
    name: '羊皮紙',
    bg: '#EDE0C8',
    bgRgb: '237, 224, 200',
    surface: '#E4D4B7',
    text: '#362B1F',
    mutedText: '#705E4A',
    border: '#CEBA97',
    accent: '#8B4513',
    isDark: false,
  },
  slate: {
    id: 'slate',
    name: '深灰護眼',
    bg: '#2B2D30',
    bgRgb: '43, 45, 48',
    surface: '#34373B',
    text: '#D8DCE2',
    mutedText: '#969DA7',
    border: '#464A50',
    accent: '#60A5FA',
    isDark: true,
  },
  dark: {
    id: 'dark',
    name: '純黑夜間',
    bg: '#121212',
    bgRgb: '18, 18, 18',
    surface: '#1D1E20',
    text: '#C8CCD0',
    mutedText: '#878D96',
    border: '#2F3236',
    accent: '#60A5FA',
    isDark: true,
  },
};

export const THEME_LIST: ThemeDefinition[] = [
  THEMES.light,
  THEMES.cream,
  THEMES.warm,
  THEMES.parchment,
  THEMES.slate,
  THEMES.dark,
];

export function getTheme(id: string): ThemeDefinition {
  if (Object.prototype.hasOwnProperty.call(THEMES, id)) {
    return THEMES[id as ThemeId];
  }
  return THEMES.cream;
}

export function hexToRgba(rgb: string, opacity: number): string {
  const safeOpacity = Number.isFinite(opacity)
    ? Math.min(1, Math.max(0.3, opacity))
    : 1;

  const trimmed = rgb.trim();
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    const fullHex =
      hex.length === 3
        ? hex
            .split('')
            .map((ch) => ch + ch)
            .join('')
        : hex;
    if (/^[0-9a-fA-F]{6}$/.test(fullHex)) {
      const r = Number.parseInt(fullHex.slice(0, 2), 16);
      const g = Number.parseInt(fullHex.slice(2, 4), 16);
      const b = Number.parseInt(fullHex.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${safeOpacity})`;
    }
  }

  return `rgba(${trimmed}, ${safeOpacity})`;
}
