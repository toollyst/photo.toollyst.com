'use client';

import { registerPanels, WorkspaceShell } from '@photo/editor';
import { canvasPanel } from '@photo/editor-canvas';
import { layersPanel } from '@photo/editor-layers';
import { photosPanel } from '@photo/editor-photos';
import { propertiesPanel } from '@photo/editor-properties';
import { quickPanel } from '@photo/editor-quick';
import { samplesPanel } from '@photo/editor-samples';
import { toolsPanel } from '@photo/editor-tools';
import { workspaceAds } from './ads';
import { desktopAppPanel } from './desktop-app';

// The workspace's panels, one line each, in the order of the Windows menu,
// the phone's tabs and the shortcuts list. A new panel is a package and a
// line here. Registered in the client's module graph, before the shell
// renders (on the server too: this module is part of the page's client code).
registerPanels([
  photosPanel,
  canvasPanel,
  layersPanel,
  toolsPanel,
  propertiesPanel,
  quickPanel,
  samplesPanel,
  desktopAppPanel,
]);

// Test builds put an MCP client of the window's Director on the page
// (apps/web/test-e2e). A plain web build never loads the Director: outside
// agents connect through the desktop app only.
if (process.env.NEXT_PUBLIC_E2E === 'true' && typeof window !== 'undefined') {
  void import('@photo/editor-assistant').then(({ installTestClient }) =>
    installTestClient(),
  );
}

/**
 * The workspace as the web ships it: every panel, and the web's ad in the
 * shell's ad places. `children` is the route's own content, on the Start tab.
 */
export function Workspace({ children }: { children: React.ReactNode }) {
  return <WorkspaceShell ads={workspaceAds()}>{children}</WorkspaceShell>;
}
