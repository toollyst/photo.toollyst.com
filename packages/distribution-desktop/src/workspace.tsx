'use client';

import { laterPanel, registerPanels, StudioShell } from '@photo/editor';
import { agentsPanel, startAgents } from '@photo/editor-ai';
import { homePanel } from '@photo/editor-home';
import { useEffect } from 'react';

/** The editor: its code comes once Home is on the screen. */
const editorPanel = laterPanel({
  fills: ['editor'],
  load: async () => (await import('@photo/editor-beginner')).beginnerPanel,
});

// The studio as the app ships it (docs/release-plan.md): Home, the editor
// and the AI (its hero on Home, its orb at the dock's end, its layer over
// the editor, Connections). Later panels draw over earlier ones in the
// editor's layer. Registered in the client's module graph, before the
// shell renders.
registerPanels([homePanel, editorPanel, agentsPanel]);

/**
 * The studio as the desktop app ships it: no ads, and the window's
 * Director serving the agents the person paired.
 */
export function Workspace() {
  useEffect(() => startAgents(), []);
  return <StudioShell />;
}
