'use client';

import {
  laterPanel,
  loadPanels,
  registerPanels,
  StudioShell,
} from '@photo/editor';
import { homePanel } from '@photo/editor-home';
import { Toaster } from '@photo/ui/components/toast';
import { TooltipProvider } from '@photo/ui/components/tooltip';
import { useEffect } from 'react';

import { desktopAppPanel } from './desktop-app';

/** The editor: its code comes once Home is on the screen. */
const editorPanel = laterPanel({
  fills: ['editor'],
  load: async () => {
    if ('__photoTestParts' in globalThis) {
      (await import('./test-parts')).registerTestParts();
    }
    return (await import('@photo/editor-beginner')).beginnerPanel;
  },
});

// The studio, in test builds only (apps/web/test-e2e): the web ships the
// site, not the editor (AGENTS.md). Home with the Mac app at its top, the
// editor, and an MCP client of the window's Director on the page. The panels
// are registered when this module loads, before the shell renders.
registerPanels([homePanel, editorPanel, desktopAppPanel]);

/** The studio, with the route's own text on Home under the cards. */
export default function Studio({ children }: { children: React.ReactNode }) {
  // After the shell's own effects, and with the editor's code here: tests
  // wait for the client, and what the studio listens to (a paste, a drop, a
  // key) is heard by then.
  useEffect(() => {
    void loadPanels().then(async () =>
      (await import('@photo/editor-ai')).installTestClient(),
    );
  }, []);
  return (
    <TooltipProvider>
      <Toaster>
        <StudioShell>{children}</StudioShell>
      </Toaster>
    </TooltipProvider>
  );
}
