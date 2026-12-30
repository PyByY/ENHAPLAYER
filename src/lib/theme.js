import { StatusBar, Style } from '@capacitor/status-bar';

export const THEME_STORAGE_KEY = 'enhaplayer.theme';
export const DEFAULT_THEME = 'red';

export const THEMES = [
  {
    id: 'red',
    name: 'Red',
    description: 'Bold crimson red — the default ENHAPLAYER look.',
    mode: 'dark',
    swatch: ['#160b10', '#3a1724', '#ef3e4a'],
  },
  {
    id: 'yaru',
    name: 'Yaru Aubergine',
    description: 'Ubuntu’s signature dark aubergine with warm orange.',
    mode: 'dark',
    swatch: ['#1a1422', '#2f223d', '#f06a2a'],
  },
  {
    id: 'midnight',
    name: 'Midnight',
    description: 'Deep blue night sky with an azure glow.',
    mode: 'dark',
    swatch: ['#0b1220', '#1a3058', '#3b9eff'],
  },
  {
    id: 'emerald',
    name: 'Emerald',
    description: 'Quiet forest greens with a fresh mint accent.',
    mode: 'dark',
    swatch: ['#0b1512', '#1b3a2f', '#2fbf8f'],
  },
  {
    id: 'rose',
    name: 'Rosewood',
    description: 'Dark plum with a warm rose accent.',
    mode: 'dark',
    swatch: ['#160d14', '#3a1d31', '#f25c9a'],
  },
  {
    id: 'amoled',
    name: 'AMOLED Black',
    description: 'True black panels for OLED screens, with vivid orange.',
    mode: 'dark',
    swatch: ['#000000', '#1c1c20', '#ff6a2a'],
  },
  {
    id: 'light',
    name: 'Yaru Light',
    description: 'A bright, paper-like Ubuntu palette for daytime.',
    mode: 'light',
    swatch: ['#f6f2f8', '#e6dcef', '#e95420'],
  },
];

const THEME_IDS = new Set(THEMES.map((theme) => theme.id));

export function normalizeTheme(id) {
  return THEME_IDS.has(id) ? id : DEFAULT_THEME;
}

export function getStoredTheme() {
  try {
    return normalizeTheme(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

const THEME_BAR_COLORS = {
  red: '#12080d',
  yaru: '#130f19',
  midnight: '#080f1c',
  emerald: '#08120f',
  rose: '#130a12',
  amoled: '#000000',
  light: '#f1eaf6',
};

export function applyTheme(id) {
  const theme = normalizeTheme(id);
  try {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme === 'light' ? 'light' : 'dark';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_BAR_COLORS[theme] || '#12080d');
    // Capacitor controls the native Android status-bar icon contrast; web/desktop
    // platforms either no-op or reject this call, so keep it best-effort.
    StatusBar.setStyle({ style: theme === 'light' ? Style.Light : Style.Dark }).catch(() => {});
  } catch {
    /* document may not be ready in non-browser contexts */
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* storage can be unavailable */
  }
  return theme;
}

export function themeById(id) {
  return THEMES.find((theme) => theme.id === normalizeTheme(id)) || THEMES[0];
}
