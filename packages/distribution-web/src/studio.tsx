'use client';

import { registerPanels, StudioShell } from '@photo/editor';
import { installTestClient } from '@photo/editor-ai';
import { beginnerPanel } from '@photo/editor-beginner';
import { homePanel } from '@photo/editor-home';
import { Toaster } from '@photo/ui/components/toast';
import { TooltipProvider } from '@photo/ui/components/tooltip';

import { desktopAppPanel } from './desktop-app';

// The studio, in test builds only (apps/web/test-e2e): the web ships the
// site, not the editor (AGENTS.md). Home with the Mac app at its top, the
// editor, and an MCP client of the window's Director on the page. Registered
// when this module loads, before the shell renders.
registerPanels([homePanel, beginnerPanel, desktopAppPanel]);
if (typeof window !== 'undefined') installTestClient();

/** The studio, with the route's own text on Home under the cards. */
export default function Studio({ children }: { children: React.ReactNode }) {
  return (
    <TooltipProvider>
      <Toaster>
        <StudioShell>{children}</StudioShell>
      </Toaster>
    </TooltipProvider>
  );
}
