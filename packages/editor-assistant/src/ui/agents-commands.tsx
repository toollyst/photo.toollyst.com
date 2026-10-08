'use client';

import type { RunCommand } from '@photo/editor';
import { CommandGroup, CommandItem } from '@photo/ui/components/command';
import { PlugZapIcon, SparklesIcon } from 'lucide-react';

import { useAgents } from '../model/agents';
import { startWithAi } from '../model/connect';

/** The AI in ⌘K: start with it, or its connection. */
export function AgentsCommands({ run }: { run: RunCommand }) {
  const any = useAgents((s) => s.agents.length > 0);
  return (
    <CommandGroup heading="AI">
      <CommandItem
        keywords={['claude', 'ai', 'agent', 'connect', 'mcp']}
        onSelect={run(startWithAi)}
      >
        <SparklesIcon />
        Start with AI
      </CommandItem>
      {any ? (
        <CommandItem
          keywords={['claude', 'ai', 'agent', 'connections', 'mode', 'folders']}
          onSelect={run(() => useAgents.getState().setOpen(true))}
        >
          <PlugZapIcon />
          AI connection settings…
        </CommandItem>
      ) : null}
    </CommandGroup>
  );
}
