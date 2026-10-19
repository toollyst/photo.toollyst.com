'use client';

import { type Locale, LocaleProvider } from '@photo/editor/i18n';
import { ThemeProvider } from 'next-themes';

/** The page's language and theme. Tooltips and toasts are the studio's. */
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
        disableTransitionOnChange
      >
        {children}
      </ThemeProvider>
    </LocaleProvider>
  );
}
