'use client';

import { useCallback, useEffect, useState } from 'react';
import { loadTheme, saveTheme } from '@/lib/storage';
import type { ThemeMode } from '@/types/workout';

export function useTheme() {
  const [theme, setTheme] = useState<ThemeMode>('light');

  useEffect(() => {
    const resolved = loadTheme();
    setTheme(resolved);
    document.documentElement.dataset.theme = resolved;
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      saveTheme(next);
      document.documentElement.dataset.theme = next;
      return next;
    });
  }, []);

  const applyResolvedTheme = useCallback((next: ThemeMode) => {
    const resolved: ThemeMode = next === 'dark' ? 'dark' : 'light';
    setTheme(resolved);
    document.documentElement.dataset.theme = resolved;
  }, []);

  return {
    theme,
    toggleTheme,
    applyResolvedTheme,
  };
}
