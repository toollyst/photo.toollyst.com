import { definePanel } from '@photo/editor';
import { PlugZapIcon } from 'lucide-react';

import { AgentStatus } from './ui/agent-status';
import { ConnectionsCommands } from './ui/connections-commands';
import { ConnectionsDialog } from './ui/connections-dialog';

/**
 * Connections: no window of its own, a dialog over the workspace, its ⌘K
 * entry and its button in the header (with a dot while an agent is on). Only a distribution that connects outside agents registers it.
 */
export const connectionsPanel = definePanel({
  id: 'connections',
  title: 'Connections',
  icon: PlugZapIcon,
  commands: ConnectionsCommands,
  overlay: ConnectionsDialog,
  places: { header: AgentStatus },
});
