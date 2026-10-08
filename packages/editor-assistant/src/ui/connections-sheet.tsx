'use client';

import { DotOrb, type OrbState } from '@photo/ai-scene';
import type { AgentMode, PairedAgent } from '@photo/platform';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@photo/ui/components/alert-dialog';
import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { Tabs, TabsList, TabsTrigger } from '@photo/ui/components/tabs';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { FolderIcon } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { callWords } from '../lib/call-words';
import { shortName } from '../lib/words';
import { latencyText } from '../model/agent-state';
import { useAgents } from '../model/agents';
import { useCallLog } from '../model/call-log';
import { startConnect } from '../model/connect';
import { useScene } from '../model/scene';
import { MODES } from './connect-flow';
import { StatusDot } from './scene-parts';

const time = (at: number) =>
  new Date(at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

/** "Pictures › Toollyst": a folder by its last two names, as Finder shows it. */
const folderName = (path: string) =>
  path.split(/[\\/]/).filter(Boolean).slice(-2).join(' › ') || path;

function orbOf(agent: PairedAgent): OrbState {
  if (agent.sessions > 0) return 'on';
  return agent.app && agent.lastSeenAt !== null ? 'closed' : 'off';
}

function statusOf(agent: PairedAgent): {
  tone: 'on' | 'warn' | 'off';
  text: ReactNode;
} {
  const latency = latencyText(agent);
  if (agent.sessions > 0) {
    return {
      tone: 'on',
      text: (
        <>
          Connected
          {latency ? (
            <>
              {' · '}
              <span className="font-mono text-xs">{latency}</span>
            </>
          ) : null}
          {agent.lastSeenAt ? ` · since ${time(agent.lastSeenAt)}` : null}
        </>
      ),
    };
  }
  if (agent.app && agent.lastSeenAt !== null) {
    return { tone: 'warn', text: `${agent.name} is closed` };
  }
  if (agent.lastSeenAt === null)
    return { tone: 'off', text: 'Not connected yet' };
  return { tone: 'off', text: `Last connected ${time(agent.lastSeenAt)}` };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="m-0 font-mono text-[11px] font-normal tracking-[0.08em] text-faint uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Applies from the agent's next call: the Director reads the mode then. */
async function changeMode(id: string, mode: AgentMode) {
  await useAgents.getState().host?.setMode(id, mode);
  useAgents.setState(({ agents }) => ({
    agents: agents.map((agent) =>
      agent.id === id ? { ...agent, mode } : agent,
    ),
  }));
}

/** Today's calls of one agent and what the person did with them. */
function Today({ agent }: { agent: PairedAgent }) {
  const calls = useCallLog((s) => s.calls);
  const notes = useScene((s) => s.notes);
  const since = new Date().setHours(0, 0, 0, 0);
  const lines = [
    ...calls.flatMap((call) => {
      const what = call.outcome === 'ok' ? callWords(call) : null;
      return call.agentId === agent.id && call.at >= since && what
        ? [{ at: call.at, what, tool: call.tool }]
        : [];
    }),
    ...notes
      .filter((note) => note.agentId === agent.id && note.at >= since)
      .map((note) => ({ at: note.at, what: note.what, tool: '' })),
  ]
    .sort((a, b) => a.at - b.at)
    .slice(-8);
  if (!lines.length) {
    return <p className="m-0 text-muted-foreground">Nothing yet today.</p>;
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {lines.map((line, index) => (
        <li
          // Lines can repeat; their place tells them apart.
          // biome-ignore lint/suspicious/noArrayIndexKey: a list in time order
          key={index}
          className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5"
        >
          <span className="font-mono text-[11px] text-faint">
            {time(line.at)}
          </span>
          <span className="[overflow-wrap:anywhere]">{line.what}</span>
          <span className="font-mono text-[11px] text-faint">{line.tool}</span>
        </li>
      ))}
    </ul>
  );
}

function RemoveAgent({ agent }: { agent: PairedAgent }) {
  const host = useAgents((s) => s.host);
  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <Button
            variant="link"
            className="h-auto p-0 text-[13px] font-normal text-destructive underline-offset-3"
          />
        }
      >
        {`Remove ${agent.name}`}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{`Remove ${agent.name}?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {`It stops reaching your photos at once. To use it again, connect it again with Start with AI.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              // The last one gone, Connections closes: nothing else opens.
              const { agents, setOpen } = useAgents.getState();
              if (agents.length === 1) setOpen(false);
              void host?.unpair(agent.id);
            }}
          >
            Remove
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** One agent: how it is connected, what it may do, its folders, today. */
function AgentSettings({ agent }: { agent: PairedAgent }) {
  const host = useAgents((s) => s.host);
  const ai = shortName(agent.name);
  const status = statusOf(agent);
  const mode = MODES.find((option) => option.mode === agent.mode) ?? MODES[1];
  return (
    <>
      <div className="flex items-center gap-3">
        <DotOrb variant="small" size={36} state={orbOf(agent)} />
        <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <DialogTitle className="m-0 text-[17px] font-medium [overflow-wrap:anywhere]">
            {agent.name}
          </DialogTitle>
          <DialogDescription
            render={<span />}
            className="flex items-center gap-2 whitespace-nowrap text-muted-foreground"
          >
            <StatusDot tone={status.tone} />
            {status.text}
          </DialogDescription>
        </div>
        <DialogClose
          render={
            <Button
              variant="outline"
              className="h-[34px] rounded-[10px] px-3.5"
            />
          }
        >
          Done
        </DialogClose>
      </div>
      <Section title={`What ${ai} can do`}>
        <ToggleGroup
          aria-label="Mode"
          value={[agent.mode]}
          onValueChange={(value: unknown[]) => {
            const next = value[0] as AgentMode | undefined;
            if (next) void changeMode(agent.id, next);
          }}
          spacing={0}
          className="w-full gap-0.5 rounded-[10px] bg-deep/60 p-[3px]"
        >
          {MODES.map((option) => (
            <ToggleGroupItem
              key={option.mode}
              value={option.mode}
              className="h-8 flex-1 rounded-lg text-muted-foreground aria-pressed:bg-foreground/10 aria-pressed:text-foreground"
            >
              {option.name}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p className="m-0 text-muted-foreground [overflow-wrap:anywhere]">
          {`${mode.text} Applies from ${ai}’s next step.`}
        </p>
      </Section>
      <Section title={`Folders ${ai} can use`}>
        {agent.folders.map((folder) => (
          <div
            key={folder}
            title={folder}
            className="flex min-h-[38px] items-center gap-2.5 rounded-[10px] bg-foreground/[0.03] px-2.5"
          >
            <FolderIcon
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {folderName(folder)}
            </span>
            <Button
              variant="ghost"
              className="h-7 rounded-lg px-2.5 font-normal text-muted-foreground"
              aria-label={`Stop letting ${agent.name} use ${folder}`}
              onClick={() => void host?.removeFolder(agent.id, folder)}
            >
              Remove
            </Button>
          </div>
        ))}
        <Button
          variant="ghost"
          className="h-[30px] self-start rounded-lg px-2.5 font-normal text-brand"
          onClick={() => void host?.addFolder(agent.id)}
        >
          Add a folder…
        </Button>
        <p className="m-0 text-xs text-faint">
          Anywhere else, you choose in a Save or Open dialog.
        </p>
      </Section>
      <Section title="Today">
        <Today agent={agent} />
      </Section>
    </>
  );
}

/**
 * Connections (17): the AI this app is connected to, what it may do, the
 * folders it may use, what it did today; another AI, or removing it. Over
 * Home or the editor, from the dock's orb, ⌘K and the app's menu.
 */
export function ConnectionsSheet() {
  const open = useAgents((s) => s.open);
  const setOpen = useAgents((s) => s.setOpen);
  const agents = useAgents((s) => s.agents);
  const [picked, setPicked] = useState<string | null>(null);
  const live = [...agents].sort((a, b) => b.sessions - a.sessions);
  const agent = agents.find((candidate) => candidate.id === picked) ?? live[0];
  return (
    <Dialog open={open && agent !== undefined} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        className="top-20 w-[600px] max-w-[calc(100%-2rem)] translate-y-0 gap-[22px] rounded-[20px] bg-popover/95 p-6 font-studio text-[13px] sm:max-w-[600px]"
      >
        {agents.length > 1 ? (
          <Tabs
            value={agent?.id ?? null}
            onValueChange={(value) => setPicked(value as string)}
          >
            <TabsList aria-label="Connected AIs">
              {agents.map((candidate) => (
                <TabsTrigger key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        ) : null}
        {agent ? <AgentSettings key={agent.id} agent={agent} /> : null}
        <div className="flex items-center gap-4 border-t border-border pt-3.5">
          <Button
            variant="link"
            className="h-auto p-0 text-[13px] font-normal text-muted-foreground underline-offset-3 hover:text-foreground"
            onClick={() => {
              setOpen(false);
              startConnect();
            }}
          >
            Add another AI
          </Button>
          <span className="flex-1" />
          {agent ? <RemoveAgent agent={agent} /> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
