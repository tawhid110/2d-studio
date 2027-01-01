import type { ThemeId } from './schema';

export interface ThemeTokens {
  color: string;
  surface: string;
  accent: string;
  text: string;
  border: string;
  grid: string;
  caption: string;
}

export const THEME_IDS: readonly ThemeId[] = [
  'dark_slate',
  'paper_editorial',
  'manga_ink',
  'terminal_dark',
  'warm_sunset',
];

export const THEME_TOKENS: Readonly<Record<ThemeId, ThemeTokens>> = {
  dark_slate: {
    color: '#0B1220',
    surface: '#111827',
    accent: '#38BDF8',
    text: '#F1F5F9',
    border: '#334155',
    grid: 'rgba(148,163,184,0.12)',
    caption: 'rgba(15,23,42,0.92)',
  },
  paper_editorial: {
    color: '#F4EFE6',
    surface: '#FFFCF5',
    accent: '#B4532A',
    text: '#29251F',
    border: '#C9BFAE',
    grid: 'rgba(95,78,56,0.12)',
    caption: 'rgba(255,252,245,0.94)',
  },
  manga_ink: {
    color: '#F7F7F4',
    surface: '#FFFFFF',
    accent: '#E11D48',
    text: '#111111',
    border: '#111111',
    grid: 'rgba(17,17,17,0.13)',
    caption: 'rgba(255,255,255,0.96)',
  },
  terminal_dark: {
    color: '#07110B',
    surface: '#0C1B12',
    accent: '#6EE7A8',
    text: '#C8F7D8',
    border: '#1C5635',
    grid: 'rgba(110,231,168,0.13)',
    caption: 'rgba(7,17,11,0.94)',
  },
  warm_sunset: {
    color: '#2A1724',
    surface: '#402235',
    accent: '#FFB36B',
    text: '#FFF1DC',
    border: '#75445A',
    grid: 'rgba(255,205,160,0.14)',
    caption: 'rgba(42,23,36,0.92)',
  },
};

export function getThemeTokens(theme: ThemeId): ThemeTokens {
  return THEME_TOKENS[theme];
}
