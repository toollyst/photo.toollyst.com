'use client';

import { clipboard } from '@photo/editor/platform';
import type { AgentMode, PairedAgent } from '@photo/platform';
import { Button } from '@photo/ui/components/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@photo/ui/components/collapsible';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { Input } from '@photo/ui/components/input';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { toast } from '@photo/ui/components/toast';
import { HelpTip, IconButton } from '@photo/ui-fields';
import {
  ChevronRightIcon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  FolderIcon,
  FolderPlusIcon,
  ImageIcon,
  PlugZapIcon,
  ShieldCheckIcon,
  Trash2Icon,
  TriangleAlertIcon,
  XIcon,
} from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';

import { useAgents } from '../model/agents';

const MODES: { value: AgentMode; label: string }[] = [
  { value: 'ask', label: 'Look only' },
  { value: 'propose', label: 'Propose changes' },
  { value: 'auto', label: 'Change directly' },
];

const MODE_HELP =
  'Look only: it reads your photos and looks at them. Propose changes: its changes wait over the photo until you Accept or Discard them. Change directly: it edits the photos itself, and Undo still takes each change back.';

/** What pairing lets an agent have, said before the person pairs it. */
const FACTS = [
  {
    icon: EyeIcon,
    text: 'It reads your open photos: their names, sizes, layers and settings.',
  },
  {
    icon: ImageIcon,
    text: 'When it asks, it gets a picture of a photo. Pictures go to the agent and its AI provider.',
  },
  {
    icon: FolderIcon,
    text: 'It opens and saves files on this computer only in folders you allow, or where you pick in a dialog.',
  },
  {
    icon: ShieldCheckIcon,
    text: 'Nothing else leaves this computer. Remove the agent here to cut it off.',
  },
];

/** The lines to paste into each agent, with its token. */
function setups(url: string, token: string) {
  const header = `Authorization: Bearer ${token}`;
  return {
    claudeCode: {
      id: 'claude-code',
      title: 'Claude Code',
      hint: 'Run this in a terminal.',
      text: `claude mcp add --scope user --transport http toollyst-photo ${url} --header "${header}"`,
    },
    // Instead of the extension: any MCP client that runs a command.
    claudeDesktop: {
      id: 'claude-desktop',
      title: 'Claude Desktop manual',
      hint: 'Add this to claude_desktop_config.json (Settings › Developer › Edit Config), then restart Claude Desktop. Needs Node.js.',
      text: JSON.stringify(
        {
          mcpServers: {
            'toollyst-photo': {
              command: 'npx',
              args: ['-y', 'mcp-remote', url, '--header', header],
            },
          },
        },
        null,
        2,
      ),
    },
  };
}

type Setup = ReturnType<typeof setups>['claudeCode'];

function seen(agent: PairedAgent) {
  if (agent.sessions > 0) return 'Connected';
  if (agent.lastSeenAt === null) return 'Not connected yet';
  return `Last connected ${new Date(agent.lastSeenAt).toLocaleString()}`;
}

async function copy(text: string, what: string) {
  try {
    await clipboard().writeText(text);
    toast.add({ title: `Copied the ${what} setup` });
  } catch {
    toast.add({ title: 'Could not copy', description: 'Select it and copy.' });
  }
}

/** Applies from the agent's next call: the Director reads the mode then. */
async function changeMode(id: string, value: string) {
  const mode = value as AgentMode;
  await useAgents.getState().host?.setMode(id, mode);
  useAgents.setState(({ agents }) => ({
    agents: agents.map((agent) =>
      agent.id === id ? { ...agent, mode } : agent,
    ),
  }));
}

function AgentRow({ agent }: { agent: PairedAgent }) {
  const host = useAgents((s) => s.host);
  const modeId = useId();
  return (
    <li
      data-testid="paired-agent"
      className="grid min-w-0 grid-cols-1 gap-2 rounded-xl border px-3 py-2"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden
          className={
            agent.sessions > 0
              ? 'size-2 shrink-0 rounded-full bg-success'
              : 'size-2 shrink-0 rounded-full bg-muted-foreground/40'
          }
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium [overflow-wrap:anywhere]">
            {agent.name}
          </p>
          <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {seen(agent)}
          </p>
        </div>
        <label htmlFor={modeId} className="sr-only">
          What {agent.name} may do
        </label>
        <NativeSelect
          id={modeId}
          size="sm"
          className="shrink-0"
          value={agent.mode}
          onChange={(event) => void changeMode(agent.id, event.target.value)}
        >
          {MODES.map((mode) => (
            <NativeSelectOption key={mode.value} value={mode.value}>
              {mode.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <IconButton
          label={`Remove ${agent.name}`}
          icon={<Trash2Icon />}
          onClick={() => void host?.unpair(agent.id)}
        />
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-1 pl-4">
        <div className="flex items-center gap-1">
          <span className="text-xs font-medium whitespace-nowrap text-muted-foreground">
            Folders it may use without asking
          </span>
          <HelpTip label="About folders">
            Inside these folders the app opens and saves files for this agent at
            once. Anywhere else, you are shown the open or save dialog and
            decide.
          </HelpTip>
        </div>
        {agent.folders.length ? (
          <ul
            aria-label={`Folders ${agent.name} may use`}
            className="grid gap-1"
          >
            {agent.folders.map((folder) => (
              <li key={folder} className="flex min-w-0 items-center gap-1">
                <FolderIcon className="size-3.5 shrink-0 text-muted-foreground" />
                <p className="min-w-0 flex-1 font-mono text-xs [overflow-wrap:anywhere]">
                  {folder}
                </p>
                <IconButton
                  label={`Stop letting ${agent.name} use ${folder}`}
                  icon={<XIcon />}
                  onClick={() => void host?.removeFolder(agent.id, folder)}
                />
              </li>
            ))}
          </ul>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          className="justify-self-start whitespace-nowrap"
          onClick={() => void host?.addFolder(agent.id)}
        >
          <FolderPlusIcon data-icon="inline-start" />
          Add a folder…
        </Button>
      </div>
    </li>
  );
}

/** Pairing one more agent: what it gets, then its name and mode. */
function AddAgent({
  onPaired,
}: {
  onPaired: (paired: { name: string; token: string }) => void;
}) {
  const host = useAgents((s) => s.host);
  const [name, setName] = useState('Claude Code');
  const [mode, setMode] = useState<AgentMode>('propose');
  const [busy, setBusy] = useState(false);
  const nameId = useId();
  const modeId = useId();
  return (
    <form
      className="grid grid-cols-1 gap-3 rounded-xl bg-muted/50 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!host || busy) return;
        setBusy(true);
        void host
          .pair(name, mode)
          .then(({ agent, token }) => onPaired({ name: agent.name, token }))
          .finally(() => setBusy(false));
      }}
    >
      <h3 className="text-sm font-medium whitespace-nowrap">Add an agent</h3>
      <ul className="grid grid-cols-1 gap-2 text-sm text-muted-foreground">
        {FACTS.map(({ icon: Icon, text }) => (
          <li key={text} className="flex min-w-0 gap-2.5">
            <Icon className="mt-0.5 size-4 shrink-0 text-brand" />
            <p className="min-w-0 [overflow-wrap:anywhere]">{text}</p>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3">
        <div className="grid min-w-0 grid-cols-1 gap-1.5">
          <label
            htmlFor={nameId}
            className="text-xs font-medium whitespace-nowrap"
          >
            Name
          </label>
          <Input
            id={nameId}
            value={name}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-1.5">
          <span className="flex items-center gap-1">
            <label
              htmlFor={modeId}
              className="text-xs font-medium whitespace-nowrap"
            >
              It may
            </label>
            <HelpTip label="About what an agent may do">{MODE_HELP}</HelpTip>
          </span>
          <NativeSelect
            id={modeId}
            className="w-full"
            value={mode}
            onChange={(event) => setMode(event.target.value as AgentMode)}
          >
            {MODES.map((option) => (
              <NativeSelectOption key={option.value} value={option.value}>
                {option.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>
      <Button
        type="submit"
        className="justify-self-start whitespace-nowrap"
        disabled={!host || busy || !name.trim()}
      >
        <PlugZapIcon />
        Add agent
      </Button>
    </form>
  );
}

/** One setup's text, to copy. */
function SetupText({
  setup,
  children,
}: {
  setup: Setup;
  /** What the row is called. */
  children: ReactNode;
}) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-1.5">
      <div className="flex min-w-0 items-center gap-1">
        {children}
        <HelpTip label={`About the ${setup.title} setup`}>{setup.hint}</HelpTip>
        <IconButton
          className="ml-auto"
          label={`Copy the ${setup.title} setup`}
          icon={<CopyIcon />}
          onClick={() => void copy(setup.text, setup.title)}
        />
      </div>
      <pre
        data-testid={`setup-${setup.id}`}
        className="max-h-40 overflow-auto rounded-lg bg-muted p-2.5 font-mono text-xs whitespace-pre-wrap [overflow-wrap:anywhere] scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
      >
        {setup.text}
      </pre>
    </div>
  );
}

/**
 * Claude Desktop: one click makes the extension (.mcpb) and opens it, and
 * Claude Desktop asks to install it. It runs on Claude's own Node.js. The
 * config to paste stays under Manual setup.
 */
function ClaudeDesktopSetup({ token, setup }: { token: string; setup: Setup }) {
  const host = useAgents((s) => s.host);
  const [busy, setBusy] = useState(false);
  const install = async () => {
    if (!host || busy) return;
    setBusy(true);
    try {
      await host.installClaudeExtension(token);
      toast.add({
        title: 'Opened in Claude Desktop',
        description:
          'Click Install there. Claude reaches your photos while this app is open.',
      });
    } catch {
      toast.add({
        title: 'Could not open Claude Desktop',
        description:
          'Install Claude Desktop and try again, or use Manual setup.',
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      aria-label="Claude Desktop"
      className="grid min-w-0 grid-cols-1 gap-1.5"
    >
      <div className="flex min-w-0 items-center gap-1">
        <h3 className="text-sm font-medium whitespace-nowrap">
          Claude Desktop
        </h3>
        <HelpTip label="About the Claude Desktop extension">
          Claude Desktop asks you to install the Toollyst Photo extension. It
          runs with Claude’s own Node.js and talks only to this app, on this
          computer.
        </HelpTip>
      </div>
      <Button
        className="justify-self-start whitespace-nowrap"
        disabled={!host || busy}
        onClick={() => void install()}
      >
        <DownloadIcon data-icon="inline-start" />
        Install in Claude Desktop
      </Button>
      <Collapsible>
        <CollapsibleTrigger
          render={
            <Button
              variant="ghost"
              size="sm"
              className="group justify-self-start whitespace-nowrap"
            />
          }
        >
          <ChevronRightIcon
            data-icon="inline-start"
            className="transition-transform group-data-[panel-open]:rotate-90 motion-reduce:transition-none"
          />
          Manual setup
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SetupText setup={setup}>
            <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">
              claude_desktop_config.json
            </span>
          </SetupText>
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}

/** The setup to paste, with the token shown this once. */
function PairedSetup({
  name,
  token,
  url,
}: {
  name: string;
  token: string;
  url: string;
}) {
  const { claudeCode, claudeDesktop } = setups(url, token);
  return (
    <div className="grid grid-cols-1 gap-3">
      <p className="text-sm [overflow-wrap:anywhere]">
        Set up {name} with one of these. Its token is shown only now: to set it
        up again, remove the agent and add it again.
      </p>
      <section
        aria-label={claudeCode.title}
        className="grid min-w-0 grid-cols-1 gap-1.5"
      >
        <SetupText setup={claudeCode}>
          <h3 className="text-sm font-medium whitespace-nowrap">
            {claudeCode.title}
          </h3>
        </SetupText>
      </section>
      <ClaudeDesktopSetup token={token} setup={claudeDesktop} />
    </div>
  );
}

/**
 * Connections: the agents paired with this app, what each may do, and
 * pairing another. Opened from ⌘K and the app's menu.
 */
export function ConnectionsDialog() {
  const open = useAgents((s) => s.open);
  const setOpen = useAgents((s) => s.setOpen);
  const endpoint = useAgents((s) => s.endpoint);
  const agents = useAgents((s) => s.agents);
  const [paired, setPaired] = useState<{
    name: string;
    token: string;
  } | null>(null);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // The token is not kept once the dialog closes.
        if (!next) setPaired(null);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {paired ? `Set up ${paired.name}` : 'Connections'}
          </DialogTitle>
          <DialogDescription>
            AI agents on this computer, like Claude Code and Claude Desktop, can
            look at and edit your open photos.
          </DialogDescription>
        </DialogHeader>
        <div className="grid max-h-[65vh] grid-cols-1 gap-4 overflow-y-auto scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
          {endpoint?.error ? (
            <div
              role="alert"
              className="flex min-w-0 gap-2.5 rounded-xl border border-destructive/40 p-3 text-sm"
            >
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
              <p className="min-w-0 [overflow-wrap:anywhere]">
                Agents can’t connect: {endpoint.error}
              </p>
            </div>
          ) : null}
          {paired && endpoint?.url ? (
            <PairedSetup
              name={paired.name}
              token={paired.token}
              url={endpoint.url}
            />
          ) : (
            <>
              {agents.length ? (
                <ul
                  aria-label="Paired agents"
                  className="grid grid-cols-1 gap-2"
                >
                  {agents.map((agent) => (
                    <AgentRow key={agent.id} agent={agent} />
                  ))}
                </ul>
              ) : null}
              <AddAgent onPaired={setPaired} />
            </>
          )}
        </div>
        {paired ? (
          <DialogFooter>
            <Button
              onClick={() => {
                setOpen(false);
                setPaired(null);
              }}
            >
              Done
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
