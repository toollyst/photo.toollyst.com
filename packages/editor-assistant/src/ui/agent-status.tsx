'use client';

import { cn } from '@photo/ui/lib/utils';
import { IconButton } from '@photo/ui-fields';
import { PlugZapIcon } from 'lucide-react';

import { useAgents } from '../model/agents';

/**
 * Connections in the header, where an app has outside agents: a dot while
 * any is connected, so the person always sees that one can act.
 */
export function AgentStatus({ className }: { className?: string }) {
  const agents = useAgents((s) => s.agents);
  const connected = agents
    .filter((agent) => agent.sessions > 0)
    .map((agent) => agent.name);
  const label = connected.length
    ? `Connections · ${connected.join(', ')} connected`
    : 'Connections';
  return (
    <span className={cn('relative inline-flex', className)}>
      <IconButton
        label={label}
        icon={<PlugZapIcon />}
        data-agents-connected={connected.length || undefined}
        onClick={() => useAgents.getState().setOpen(true)}
      />
      {connected.length ? (
        <span
          aria-hidden
          className="pointer-events-none absolute top-1 right-1 size-2 rounded-full bg-success ring-2 ring-sidebar"
        />
      ) : null}
    </span>
  );
}
