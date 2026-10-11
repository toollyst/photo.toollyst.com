'use client';

import { useEffect } from 'react';

import { useAgents } from '../model/agents';
import { ConnectFlow } from './connect-flow';

/**
 * Drawn once over Home and the editor: Start with AI (03–06). Connections
 * is Settings' AI section (`aiSettings`).
 */
export function AgentsOverlay() {
  // The orb and the AI's hello say an agent connected; no toast as well.
  useEffect(() => {
    useAgents.setState({ announce: false });
    return () => useAgents.setState({ announce: true });
  }, []);
  return <ConnectFlow />;
}
