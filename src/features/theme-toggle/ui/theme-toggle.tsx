'use client';

import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useSyncExternalStore } from 'react';

import { IconButton } from '@/src/shared/ui/icon-button';

const NEXT = { system: 'light', light: 'dark', dark: 'system' } as const;
type Theme = keyof typeof NEXT;

const LABEL: Record<Theme, string> = {
  system: 'Theme: system',
  light: 'Theme: light',
  dark: 'Theme: dark',
};

const noop = () => () => {};

/** Cycles system → light → dark. */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  // The theme is only known in the browser; render the neutral state until then.
  const mounted = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const current: Theme =
    mounted && theme && theme in NEXT ? (theme as Theme) : 'system';
  const Icon =
    current === 'light' ? SunIcon : current === 'dark' ? MoonIcon : MonitorIcon;

  return (
    <IconButton
      label={LABEL[current]}
      icon={<Icon />}
      onClick={() => setTheme(NEXT[current])}
    />
  );
}
