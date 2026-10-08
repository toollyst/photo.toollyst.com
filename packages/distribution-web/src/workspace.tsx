'use client';

import {
  handleMakeOne,
  registerPanels,
  StudioShell,
  stopReplay,
  useLocalePath,
  usePhotoStore,
} from '@photo/editor';
import { useHostNavigate } from '@photo/editor/host';
import { beginnerPanel } from '@photo/editor-beginner';
import {
  cdnSampleSource,
  homePanel,
  registerSampleSource,
} from '@photo/editor-home';
import { samplePanel } from '@photo/editor-samples';
import { useEffect } from 'react';

import { DESKTOP_APP_PATH, desktopAppPanel } from './desktop-app';

// The studio as the web ships it (docs/release-plan.md): Home with the Mac
// app at its top, the editor and a sample's card and replay. The AI is the
// desktop app's. Registered in the client's module graph, before the shell
// renders (on the server too: this module is part of the page's client code).
registerPanels([homePanel, beginnerPanel, samplePanel, desktopAppPanel]);
registerSampleSource(cdnSampleSource);

// Test builds put an MCP client of the window's Director on the page
// (apps/web/test-e2e). A plain web build never loads the Director: outside
// agents connect through the desktop app only.
if (process.env.NEXT_PUBLIC_E2E === 'true' && typeof window !== 'undefined') {
  void import('@photo/editor-assistant').then(({ installTestClient }) =>
    installTestClient(),
  );
}

/**
 * The studio as the web ships it. `children` is the route's own text (the
 * site's Start, a tool's page), on Home under the cards. Ads wait for their
 * place (docs/release-plan.md §5), and a sample's "Make one with my photo"
 * goes Home, to the Mac app's page.
 */
export function Workspace({ children }: { children: React.ReactNode }) {
  const navigate = useHostNavigate();
  const path = useLocalePath();
  useEffect(
    () =>
      handleMakeOne(() => {
        // The page's text shows on Home only: leave the sample (and its
        // replay) for Home, where the Mac app's page then shows.
        stopReplay();
        usePhotoStore.getState().showStart();
        navigate(path(DESKTOP_APP_PATH));
      }),
    [navigate, path],
  );
  return <StudioShell>{children}</StudioShell>;
}
