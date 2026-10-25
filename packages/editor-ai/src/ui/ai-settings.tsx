'use client';

import {
  closeSettings,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  type SettingsSection,
} from '@photo/editor';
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
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@photo/ui/components/collapsible';
import { RadioGroup, RadioGroupItem } from '@photo/ui/components/radio-group';
import { Switch } from '@photo/ui/components/switch';
import { cn } from '@photo/ui/lib/utils';
import { DotOrb, type OrbState } from '@photo/ui-scene';
import { FolderIcon, SparklesIcon } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { callWords } from '../lib/call-words';
import { sentWords } from '../lib/sent';
import { shortName } from '../lib/words';
import { latencyText } from '../model/agent-state';
import { useAgents } from '../model/agents';
import { sentToday, useCallLog } from '../model/call-log';
import { startConnect } from '../model/connect';
import { useScene } from '../model/scene';
import { MODES, whatGoes } from './connect-flow';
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

/** Applies from the agent's next call: the Director reads the mode then. */
async function changeMode(id: string, mode: AgentMode) {
  await useAgents.getState().host?.setMode(id, mode);
  useAgents.setState(({ agents }) => ({
    agents: agents.map((agent) =>
      agent.id === id ? { ...agent, mode } : agent,
    ),
  }));
}

/** Applies from the agent's next call, as the mode does. */
async function changeShareLocation(id: string, shareLocation: boolean) {
  await useAgents.getState().host?.setShareLocation(id, shareLocation);
  useAgents.setState(({ agents }) => ({
    agents: agents.map((agent) =>
      agent.id === id ? { ...agent, shareLocation } : agent,
    ),
  }));
}

/** Whether the agent is told where photos were taken (RT-172). */
function ShareLocation({ agent }: { agent: PairedAgent }) {
  const ai = shortName(agent.name);
  const id = `share-location-${agent.id}`;
  return (
    <SettingsRow className="gap-3 py-2">
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <label htmlFor={id} className="whitespace-nowrap">
          Share where photos were taken
        </label>
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {`Off, ${ai} isn’t told where any photo was taken: not in what it reads, not in files it gets.`}
        </p>
      </div>
      <Switch
        id={id}
        checked={agent.shareLocation}
        onCheckedChange={(on) => void changeShareLocation(agent.id, on)}
      />
    </SettingsRow>
  );
}

/** Another AI: Start with AI, in place of Settings. */
function connectAnother() {
  closeSettings();
  startConnect();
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
          <span className="font-mono text-2xs text-faint">{time(line.at)}</span>
          <span className="[overflow-wrap:anywhere]">{line.what}</span>
          <span className="font-mono text-2xs text-faint">{line.tool}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * What this app gave the agent to read today, by rule of thumb: it counts
 * against the person's AI plan, and the AI reads it all again each turn.
 */
function SentNote({ agent }: { agent: PairedAgent }) {
  const sent = sentToday(
    useCallLog((s) => s.sent),
    agent.id,
  );
  if (!sent.tokens) return null;
  return (
    <SettingsNote>
      {`Today this app gave ${shortName(agent.name)} ${sentWords(sent)} to read. The AI reads the conversation again on each turn, so a long session adds up on your plan; a new conversation starts small.`}
    </SettingsNote>
  );
}

function RemoveAgent({ agent }: { agent: PairedAgent }) {
  const host = useAgents((s) => s.host);
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={
          <Button
            variant="link"
            className="h-auto p-0 text-(length:--text-ui) font-normal text-destructive underline-offset-3"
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
              setOpen(false);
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

/** One agent's row in the list: its orb, how it is connected, Show. */
function AgentRow({
  agent,
  shown,
  onShow,
}: {
  agent: PairedAgent;
  shown: boolean;
  /** Null with a single agent: it is always the one shown. */
  onShow: (() => void) | null;
}) {
  const status = statusOf(agent);
  return (
    <SettingsRow
      className={cn('min-h-[52px] gap-3', shown && 'bg-foreground/[0.07]')}
    >
      <DotOrb variant="small" size={28} state={orbOf(agent)} />
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="[overflow-wrap:anywhere]">{agent.name}</span>
        <span className="flex items-center gap-2 text-xs whitespace-nowrap text-muted-foreground">
          <StatusDot tone={status.tone} />
          {status.text}
        </span>
      </div>
      {onShow ? (
        <Button
          variant="ghost"
          size="sm"
          disabled={shown}
          aria-label={`Show ${agent.name}`}
          className="h-7 px-2.5 text-(length:--text-ui) font-normal text-muted-foreground disabled:opacity-100"
          onClick={onShow}
        >
          {shown ? 'Shown below' : 'Show'}
        </Button>
      ) : null}
    </SettingsRow>
  );
}

/** What one agent may do, the folders it may use, what it did today. */
function AgentSettings({ agent }: { agent: PairedAgent }) {
  const host = useAgents((s) => s.host);
  const ai = shortName(agent.name);
  return (
    <>
      <SettingsGroup title={`What ${ai} can do`}>
        <RadioGroup
          aria-label={`What ${ai} can do`}
          value={agent.mode}
          onValueChange={(value) =>
            void changeMode(agent.id, value as AgentMode)
          }
          className="flex flex-col gap-1"
        >
          {MODES.map((option) => (
            // biome-ignore lint/a11y/noLabelWithoutControl: the radio is inside
            <label
              key={option.mode}
              className="flex min-h-[46px] cursor-pointer items-center gap-3 rounded-lg bg-foreground/[0.03] px-3 py-1.5 transition-colors hover:bg-foreground/[0.06] has-data-checked:bg-brand/12"
            >
              <RadioGroupItem
                value={option.mode}
                className="data-checked:bg-brand"
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="whitespace-nowrap">{option.name}</span>
                <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  {option.text}
                </span>
              </span>
            </label>
          ))}
        </RadioGroup>
        <ShareLocation agent={agent} />
        <SettingsNote>{`Applies from ${ai}’s next step.`}</SettingsNote>
        <SettingsNote>{whatGoes(ai)}</SettingsNote>
      </SettingsGroup>
      <SettingsGroup title={`Folders ${ai} can use`}>
        {agent.folders.map((folder) => (
          <SettingsRow key={folder} className="min-h-10 gap-2.5 pr-1.5">
            <FolderIcon
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span
              title={folder}
              className="min-w-0 flex-1 [overflow-wrap:anywhere]"
            >
              {folderName(folder)}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2.5 text-(length:--text-ui) font-normal text-muted-foreground"
              aria-label={`Stop letting ${agent.name} use ${folder}`}
              onClick={() => void host?.removeFolder(agent.id, folder)}
            >
              Remove
            </Button>
          </SettingsRow>
        ))}
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2.5 text-(length:--text-ui) self-start font-normal text-brand"
          onClick={() => void host?.addFolder(agent.id)}
        >
          Add a folder…
        </Button>
        <SettingsNote>
          Anywhere else, you choose in a Save or Open dialog.
        </SettingsNote>
      </SettingsGroup>
      <Collapsible className="flex flex-col gap-3 border-t border-border pt-3.5">
        <div className="flex items-center gap-4">
          <CollapsibleTrigger
            render={
              <Button
                variant="link"
                className="h-auto p-0 text-(length:--text-ui) font-normal text-muted-foreground underline-offset-3 hover:text-foreground"
              />
            }
          >
            {`What ${ai} did today`}
          </CollapsibleTrigger>
          <span className="flex-1" />
          <RemoveAgent agent={agent} />
        </div>
        <CollapsibleContent>
          <Today agent={agent} />
        </CollapsibleContent>
      </Collapsible>
      <SentNote agent={agent} />
    </>
  );
}

/**
 * Settings › AI (was Connections, 17): the AIs this app is connected to,
 * what the shown one may do, the folders it may use, what it did today;
 * another AI, or removing one.
 */
function AiPane() {
  const agents = useAgents((s) => s.agents);
  const [picked, setPicked] = useState<string | null>(null);
  const live = [...agents].sort((a, b) => b.sessions - a.sessions);
  const agent = agents.find((candidate) => candidate.id === picked) ?? live[0];
  if (!agent) {
    return (
      <SettingsRow className="justify-between gap-4">
        <span className="text-muted-foreground">No AI is connected.</span>
        <Button
          size="sm"
          className="h-7 px-2.5 text-(length:--text-ui)"
          onClick={connectAnother}
        >
          Connect an AI…
        </Button>
      </SettingsRow>
    );
  }
  return (
    <>
      <SettingsGroup title="Connected">
        {live.map((each) => (
          <AgentRow
            key={each.id}
            agent={each}
            shown={each.id === agent.id}
            onShow={live.length > 1 ? () => setPicked(each.id) : null}
          />
        ))}
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2.5 text-(length:--text-ui) self-start font-normal text-brand"
          onClick={connectAnother}
        >
          Connect another AI…
        </Button>
      </SettingsGroup>
      <AgentSettings key={agent.id} agent={agent} />
    </>
  );
}

/** Beside AI in the list: how many are connected now. */
function AiBadge() {
  const on = useAgents(
    (s) => s.agents.filter((agent) => agent.sessions > 0).length,
  );
  return on ? (
    <span className="text-2xs whitespace-nowrap text-success">{`${on} on`}</span>
  ) : null;
}

/** The AI's section of Settings. */
export const aiSettings: SettingsSection = {
  id: 'ai',
  title: 'AI',
  icon: SparklesIcon,
  tint: 'bg-brand/70',
  order: 10,
  Badge: AiBadge,
  Pane: AiPane,
};
