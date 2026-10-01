'use client';

import type { RunCommand } from '@photo/editor';
import { CommandGroup, CommandItem } from '@photo/ui/components/command';
import { PlugZapIcon } from 'lucide-react';

import { useAgents } from '../model/agents';

/** Connections in ⌘K. */
export function ConnectionsCommands({ run }: { run: RunCommand }) {
  return (
    <CommandGroup heading="Agents">
      <CommandItem
        keywords={['mcp', 'claude', 'ai', 'agent', 'pair']}
        onSelect={run(() => useAgents.getState().setOpen(true))}
      >
        <PlugZapIcon />
        Connections…
      </CommandItem>
    </CommandGroup>
  );
}
