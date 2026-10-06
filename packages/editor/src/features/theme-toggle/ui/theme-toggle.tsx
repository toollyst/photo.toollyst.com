'use client';

import { IconButton } from '@photo/ui-fields';
import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useSyncExternalStore } from 'react';

import { msg, useT } from '../../../shared/i18n';

const NEXT = { system: 'light', light: 'dark', dark: 'system' } as const;
type Theme = keyof typeof NEXT;

const LABEL: Record<Theme, string> = {
  system: msg('Theme: system'),
  light: msg('Theme: light'),
  dark: msg('Theme: dark'),
};

const noop = () => () => {};

const CHOICE_ATTRIBUTE = 'data-theme-choice';

/** Copies the saved choice (next-themes' "theme" key) to <html> before the first paint. */
export const themeBootScript = `(function(){try{document.documentElement.setAttribute(${JSON.stringify(CHOICE_ATTRIBUTE)},localStorage.getItem('theme')||'system')}catch(e){}})();`;

/** Cycles system → light → dark. */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const t = useT();
  // The theme is only known in the browser.
  const mounted = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const current: Theme =
    mounted && theme && theme in NEXT ? (theme as Theme) : 'system';

  useEffect(() => {
    if (mounted)
      document.documentElement.setAttribute(CHOICE_ATTRIBUTE, current);
  }, [mounted, current]);

  return (
    <IconButton
      label={t(LABEL[current])}
      // All three icons render; CSS shows the one for <html data-theme-choice>,
      // so the right icon shows from the first paint.
      icon={
        <>
          <MonitorIcon className="theme-when-system" />
          <SunIcon className="theme-when-light" />
          <MoonIcon className="theme-when-dark" />
        </>
      }
      onClick={() => setTheme(NEXT[current])}
    />
  );
}

export function ThemeBootScript() {
  return (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed inline script with no user input.
      dangerouslySetInnerHTML={{ __html: themeBootScript }}
      suppressHydrationWarning
    />
  );
}
