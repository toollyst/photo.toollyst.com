'use client';

import {
  cdnSampleSource,
  handleMakeOne,
  registerPanels,
  registerSampleSource,
  StudioShell,
} from '@photo/editor';
import { agentsPanel, startAgents, startWithAi } from '@photo/editor-assistant';
import { beginnerPanel } from '@photo/editor-beginner';
import { homePanel } from '@photo/editor-home';
import { samplePanel } from '@photo/editor-samples';
import { useEffect } from 'react';

// The studio as the app ships it (docs/release-plan.md): Home, the editor,
// a sample's card and replay, and the AI (its hero on Home, its orb at the
// dock's end, its layer over the editor, Connections). Later panels draw
// over earlier ones in the editor's layer. Registered in the client's
// module graph, before the shell renders.
registerPanels([homePanel, beginnerPanel, samplePanel, agentsPanel]);
registerSampleSource(cdnSampleSource);

/**
 * The studio as the desktop app ships it: no ads, the window's Director
 * serving the agents the person paired, and a sample's "Make one with my
 * photo" starting with the AI.
 */
export function Workspace() {
  useEffect(() => startAgents(), []);
  useEffect(() => handleMakeOne(startWithAi), []);
  return <StudioShell />;
}
