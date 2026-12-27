import { useEffect, useState } from 'react';

export type ThemeChoice = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'pocketbook-theme';

function readStoredTheme(): ThemeChoice {
  let storedTheme: string | null = null;
  try {
    storedTheme = localStorage.getItem(STORAGE_KEY);
  } catch {
    return 'system';
  }
  if (storedTheme === 'light' || storedTheme === 'dark') {
    return storedTheme;
  }
  return 'system';
}

function storeTheme(theme: ThemeChoice): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Stockage refusé par le navigateur : le thème vaut pour cette visite seulement.
  }
}

export function useTheme() {
  const [theme, setTheme] = useState<ThemeChoice>(readStoredTheme);
  const [isDark, setIsDark] = useState(() => document.documentElement.classList.contains('dark'));

  useEffect(() => {
    const systemPreference = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      const shouldBeDark = theme === 'dark' || (theme === 'system' && systemPreference.matches);
      document.documentElement.classList.toggle('dark', shouldBeDark);
      setIsDark(shouldBeDark);
    };
    applyTheme();
    systemPreference.addEventListener('change', applyTheme);
    return () => systemPreference.removeEventListener('change', applyTheme);
  }, [theme]);

  const chooseTheme = (choice: ThemeChoice) => {
    storeTheme(choice);
    setTheme(choice);
  };
  return { theme, isDark, chooseTheme };
}
