import { ThemeProvider } from 'next-themes';
import { Toaster } from '@/src/shared/ui/shadcn/toast';
import { TooltipProvider } from '@/src/shared/ui/shadcn/tooltip';

import { ToolRegistry } from './tool-registry';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <TooltipProvider>
        <Toaster>
          <ToolRegistry>{children}</ToolRegistry>
        </Toaster>
      </TooltipProvider>
    </ThemeProvider>
  );
}
