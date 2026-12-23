'use client';

import { type Locale, LocaleProvider } from '@photo/editor/i18n';
import { ThemeProvider } from 'next-themes';

/**
 * The page's language and theme. Tooltips and toasts are the studio's. The
 * web ships only the site, which is always light (its pop look has no dark,
 * user 2026-10-26), set before the first paint; the test build's studio
 * follows the system as the desktop app does.
 */
export function WebProviders({
  locale = 'en',
  children,
}: {
  /** The page's language; its texts are registered before this renders. */
  locale?: Locale;
  children: React.ReactNode;
}) {
  return (
    <LocaleProvider locale={locale}>
      <ThemeProvider
        attribute="class"
        defaultTheme="system"
        enableSystem
        forcedTheme={
          process.env.NEXT_PUBLIC_E2E === 'true' ? undefined : 'light'
        }
        disableTransitionOnChange
      >
        {children}
      </ThemeProvider>
    </LocaleProvider>
  );
}
