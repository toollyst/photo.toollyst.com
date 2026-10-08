'use client';

import { useEffect } from 'react';

import { useAgents } from '../model/agents';
import { startConnect } from '../model/connect';
import { ConnectFlow } from './connect-flow';
import { ConnectionsSheet } from './connections-sheet';

/**
 * Drawn once over Home and the editor: Start with AI (03–06) and
 * Connections (17). Asked for Connections with no AI yet (the app's menu,
 * ⌘K), it starts with AI instead.
 */
export function AgentsOverlay() {
  const open = useAgents((s) => s.open);
  const none = useAgents((s) => s.agents.length === 0);
  // The orb and the AI's hello say an agent connected; no toast as well.
  useEffect(() => {
    useAgents.setState({ announce: false });
    return () => useAgents.setState({ announce: true });
  }, []);
  useEffect(() => {
    if (!open || !none) return;
    useAgents.getState().setOpen(false);
    startConnect();
  }, [open, none]);
  return (
    <>
      <ConnectFlow />
      <ConnectionsSheet />
    </>
  );
}
