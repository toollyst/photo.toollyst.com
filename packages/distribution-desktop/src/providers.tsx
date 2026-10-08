'use client';

import { Toaster } from '@photo/ui/components/toast';
import { TooltipProvider } from '@photo/ui/components/tooltip';
import { ThemeProvider } from 'next-themes';

export function DesktopProviders({ children }: { children: React.ReactNode }) {
  return (
    // Dark only in release 1 (docs/release-plan.md §5).
    <ThemeProvider
      attribute="class"
      forcedTheme="dark"
      disableTransitionOnChange
    >
      <TooltipProvider>
        <Toaster>{children}</Toaster>
      </TooltipProvider>
    </ThemeProvider>
  );
}
