'use client';

// Registered here, in the client's module graph, before the shell renders
// (on the server too: this module is part of the page's client code).
import './panels';

import { type WorkspaceAds, WorkspaceShell } from '../pages/workspace';

export type { WorkspaceAds };

/** The workspace with its panels: what a distribution puts on its pages. */
export function WorkspaceLayout(props: {
  children: React.ReactNode;
  ads?: WorkspaceAds | null;
}) {
  return <WorkspaceShell {...props} />;
}
