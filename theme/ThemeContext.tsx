import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  THEMES, DEFAULT_THEME_ID, DEFAULT_COLORS, customTheme, readColors,
  type AppTheme, type CustomColors,
} from './theme';

const THEME_KEY = '@shopping_theme_id';
const COLORS_KEY = '@shopping_theme_colors';

interface ThemeContextValue {
  theme: AppTheme;
  themeId: string;
  colors: CustomColors;
  setThemeId: (id: string, colors?: CustomColors) => Promise<void>;
  ready: boolean;
}

const defaults = { themeId: DEFAULT_THEME_ID, colors: DEFAULT_COLORS };
const ThemeContext = createContext<ThemeContextValue>({
  ...defaults, theme: THEMES[0], setThemeId: async () => {}, ready: false,
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<typeof defaults | null>(null);
  const { themeId, colors } = preferences ?? defaults;

  useEffect(() => {
    AsyncStorage.multiGet([THEME_KEY, COLORS_KEY]).then(([[, id], [, saved]]) => {
      const supported = id === 'custom' || THEMES.some(t => t.id === id);
      setPreferences({ themeId: id && supported ? id : DEFAULT_THEME_ID, colors: readColors(saved) });
    }).catch(() => setPreferences(defaults));
  }, []);

  const setThemeId = async (id: string, next = colors) => {
    setPreferences({ themeId: id, colors: next });
    await AsyncStorage.multiSet([[THEME_KEY, id], [COLORS_KEY, JSON.stringify(next)]]);
  };

  const theme = themeId === 'custom' ? customTheme(colors) : THEMES.find(t => t.id === themeId) ?? THEMES[0];
  return (
    <ThemeContext.Provider value={{ theme, themeId, colors, setThemeId, ready: preferences !== null }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
