'use client';

import { type Locale, LocaleProvider } from '@photo/editor';
import { Toaster } from '@photo/ui/components/toast';
import { TooltipProvider } from '@photo/ui/components/tooltip';
import { ThemeProvider } from 'next-themes';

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
      {/* Dark only in release 1 (docs/release-plan.md §5). */}
      <ThemeProvider
        attribute="class"
        forcedTheme="dark"
        disableTransitionOnChange
      >
        <TooltipProvider>
          <Toaster>{children}</Toaster>
        </TooltipProvider>
      </ThemeProvider>
    </LocaleProvider>
  );
}
