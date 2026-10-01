'use client';

import { registerPanels, WorkspaceShell } from '@photo/editor';
import { connectionsPanel, startAgents } from '@photo/editor-assistant';
import { canvasPanel } from '@photo/editor-canvas';
import { layersPanel } from '@photo/editor-layers';
import { photosPanel } from '@photo/editor-photos';
import { propertiesPanel } from '@photo/editor-properties';
import { quickPanel } from '@photo/editor-quick';
import { samplesPanel } from '@photo/editor-samples';
import { toolsPanel } from '@photo/editor-tools';
import { useEffect } from 'react';

import { DesktopStart } from './start-page';

// The web's panels in the web's order, and Connections, where outside
// agents are paired. Registered in the client's module graph, before the
// shell renders.
registerPanels([
  photosPanel,
  canvasPanel,
  layersPanel,
  toolsPanel,
  propertiesPanel,
  quickPanel,
  samplesPanel,
  connectionsPanel,
]);

/**
 * The workspace as the desktop app ships it: every panel, no ads, and the
 * window's Director serving the agents the person paired.
 */
export function Workspace() {
  useEffect(() => startAgents(), []);
  return (
    <WorkspaceShell>
      <DesktopStart />
    </WorkspaceShell>
  );
}
