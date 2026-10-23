import { openSettings } from '@photo/editor';
import type { AgentMode } from '@photo/platform';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { aiStateOf } from './agent-state';
import { useAgents } from './agents';

/*
 * Start with AI (03–06): which AI, whether this Mac has it, what it may do,
 * then waiting for it to say hello. Full-window screens over Home or the
 * editor; the pairing is made at "Connect".
 */

export type AiApp = 'claude-desktop' | 'claude-code';

/** 03 choose, 04 find Claude Desktop, 05 what it may do, 06 waiting. */
type ConnectScreen = 'choose' | 'find' | 'mode' | 'waiting';

/** Looking for Claude Desktop on this Mac (04). */
type FindState = 'looking' | 'found' | 'missing' | 'unsupported';

export const APP_NAMES: Record<AiApp, string> = {
  'claude-desktop': 'Claude Desktop',
  'claude-code': 'Claude Code',
};

type ConnectState = {
  screen: ConnectScreen | null;
  app: AiApp;
  find: FindState;
  mode: AgentMode;
  /** The agent paired at Connect, whose hello the waiting screen waits for. */
  agentId: string | null;
  /** Claude Code's line to paste, with its token (shown this once). */
  command: string | null;
  /** The line's key shows in clear: the person asked to see it. */
  revealed: boolean;
  busy: boolean;
};

export const useConnect = create<ConnectState>()(() => ({
  screen: null,
  app: 'claude-desktop',
  find: 'looking',
  mode: 'propose',
  agentId: null,
  command: null,
  revealed: false,
  busy: false,
}));

/** Opens Start with AI at its first screen. */
export const startConnect = () =>
  useConnect.setState({
    screen: 'choose',
    agentId: null,
    command: null,
    revealed: false,
    busy: false,
  });

/** Leaves the flow; the token of a Claude Code setup is not kept. */
export const closeConnect = () =>
  useConnect.setState({
    screen: null,
    command: null,
    revealed: false,
    busy: false,
  });

/** Shows or hides the key in Claude Code's line (06). */
export const revealKey = (revealed: boolean) =>
  useConnect.setState({ revealed });

/**
 * Whether a pairing's key shows in the window now: no agent may picture
 * the window then (another one would read it).
 */
export const keyShowing = () => {
  const { screen, command, revealed } = useConnect.getState();
  return screen === 'waiting' && command !== null && revealed;
};

/** Seen long enough to read "Looking for Claude Desktop…". */
const LOOK_MS = 700;

/** Looks for Claude Desktop on this Mac (04): found goes on to 05. */
export async function findClaudeDesktop({ quietly = false } = {}) {
  const host = useAgents.getState().host;
  if (!host) return;
  if (!quietly) useConnect.setState({ find: 'looking' });
  const [check] = await Promise.all([
    host.findClaudeDesktop().catch(() => ({
      supported: true,
      installed: false,
    })),
    quietly ? null : new Promise((done) => setTimeout(done, LOOK_MS)),
  ]);
  if (useConnect.getState().screen !== 'find') return;
  if (!check.supported) useConnect.setState({ find: 'unsupported' });
  else if (!check.installed) useConnect.setState({ find: 'missing' });
  else useConnect.setState({ find: 'found', screen: 'mode' });
}

/** Picks the AI (03): Claude Desktop is looked for first. */
export function chooseApp(app: AiApp) {
  useConnect.setState({ app });
  if (app === 'claude-code') {
    useConnect.setState({ screen: 'mode' });
    return;
  }
  useConnect.setState({ screen: 'find' });
  void findClaudeDesktop();
}

/** One screen back. */
export function backConnect() {
  const { screen, app } = useConnect.getState();
  if (screen === 'find') useConnect.setState({ screen: 'choose' });
  if (screen === 'mode') {
    useConnect.setState({
      screen: app === 'claude-desktop' ? 'find' : 'choose',
    });
    if (app === 'claude-desktop') void findClaudeDesktop();
  }
}

const claudeCodeCommand = (url: string, token: string) =>
  `claude mcp add --scope user --transport http toollyst-photo ${url} --header "Authorization: Bearer ${token}"`;

/** Claude Code's line as it shows: its key as dots, as long (no jump on Show). */
export const maskedCommand = (command: string) =>
  command.replace(
    /(Bearer )([^"\s]+)/,
    (_, bearer: string, key: string) => bearer + '•'.repeat(key.length),
  );

/**
 * Connect (05): pairs the AI with what it may do. Claude Desktop is handed
 * its extension, and asks to install it; Claude Code gets its line to
 * paste. Then the waiting screen (06).
 */
export async function connectAi() {
  const { host, endpoint } = useAgents.getState();
  const { app, mode, busy } = useConnect.getState();
  if (!host || busy) return;
  useConnect.setState({ busy: true });
  let paired: string | null = null;
  try {
    const { agent, token } = await host.pair(APP_NAMES[app], mode);
    paired = agent.id;
    if (app === 'claude-desktop') {
      await host.installClaudeExtension(token);
      useConnect.setState({ agentId: agent.id, command: null });
    } else {
      if (!endpoint?.url) throw new Error(endpoint?.error ?? 'No endpoint.');
      useConnect.setState({
        agentId: agent.id,
        command: claudeCodeCommand(endpoint.url, token),
        revealed: false,
      });
    }
    useConnect.setState({ screen: 'waiting' });
  } catch {
    // Half made is not kept: the pairing goes with its failed setup.
    if (paired) void host.unpair(paired).catch(() => {});
    // The app's endpoint did not start (its port is taken): say why.
    const problem = useAgents.getState().endpoint?.error;
    toast.add({
      title: `Could not connect ${APP_NAMES[app]}`,
      description: problem
        ? `Agents can’t connect: ${problem}`
        : app === 'claude-desktop'
          ? 'Open Claude Desktop once, then try again.'
          : 'This app could not start its connection. Restart it and try again.',
    });
  } finally {
    useConnect.setState({ busy: false });
  }
}

/** Opens Claude Desktop, or says why it could not. */
export async function openClaudeDesktop() {
  try {
    await useAgents.getState().host?.openClaudeDesktop();
  } catch {
    toast.add({
      title: 'Could not open Claude Desktop',
      description: 'Open it from your Applications folder.',
    });
  }
}

/**
 * "Start with AI": connects one when none is; opens Claude Desktop when it
 * is closed; shows the connection when one is on.
 */
export function startWithAi() {
  const { state } = aiStateOf(useAgents.getState().agents, false);
  if (state === 'closed') void openClaudeDesktop();
  else if (state === 'on') openSettings('ai');
  else startConnect();
}

/**
 * Connections (the app's menu, the orb): Settings at the AI, or Start with
 * AI while none is connected.
 */
export function showConnections() {
  if (useAgents.getState().agents.length) openSettings('ai');
  else startConnect();
}
