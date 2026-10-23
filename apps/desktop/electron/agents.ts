// Outside agents, the app's half (docs/ai-and-platform.md §5): the pairings
// in the data folder, the localhost MCP endpoint, and the sessions passed to
// the window, whose Director answers them. The window serves sessions once
// it has started; until then a new session waits for it a little.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import {
  AuthError,
  type JsonRpcNotification,
  type JsonRpcResponse,
} from '@photo/director-mcp';
import {
  buildClaudeExtension,
  EXTENSION_FILE_NAME,
} from '@photo/director-mcp-claude';
import {
  createPairings,
  type HttpConnection,
  type McpHttpServer,
  sessionNotices,
  startMcpHttpServer,
} from '@photo/director-mcp-http';
import type {
  AgentEndpoint,
  AgentMode,
  ClaudeDesktopCheck,
  PairedAgent,
} from '@photo/platform';
import { findClaudeDesktop } from '@photo/platform-desktop/main';
import { type BrowserWindow, ipcMain, type WebContents } from 'electron';

import { createAgentFiles } from './agent-files';
import {
  CHANNELS,
  type SessionCall,
  type SessionCallBody,
  type SessionReply,
} from './channels';
import { testEnv } from './test-env';

/** The port agents are told: fixed, so their setup keeps working. */
export const MCP_PORT = 17468;

/** How long a new session waits for the window to be ready. */
const WINDOW_WAIT = 15_000;

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

/** A mode the window names, as one there is (the safest when it is not). */
const modeOf = (mode: unknown): AgentMode =>
  mode === 'propose' || mode === 'auto' ? mode : 'ask';

export function startAgents({
  dataFolder,
  port,
  window: appWindow,
  allowPhoto,
  claudeExtension,
}: {
  dataFolder: string;
  port: number;
  /** The app's window, for the dialogs that ask the person. */
  window: () => BrowserWindow | null;
  /** A file read for an agent may be opened again from where it is. */
  allowPhoto: (path: string) => void;
  /** What Claude Desktop's extension is made of, and how to hand it over. */
  claudeExtension: {
    /** The app's version: the extension's. */
    version: string;
    /** The bridge, bundled into one file. */
    server(): string;
    /** Opens a file with the system; resolves to '' or what went wrong. */
    open(path: string): Promise<string>;
  };
}) {
  const file = join(dataFolder, 'agents.json');
  const pairings = createPairings({
    read() {
      try {
        return readFileSync(file, 'utf8');
      } catch {
        return null;
      }
    },
    write(text) {
      mkdirSync(dataFolder, { recursive: true });
      writeFileSync(file, text, { mode: 0o600 });
    },
  });
  const sessions = new Map<string, number>();
  /** How long each agent's app took to answer the last ping, ms. */
  const latencies = new Map<string, number>();
  const files = createAgentFiles({
    dataFolder,
    nameOf: (id) => pairings.get(id)?.name ?? 'An agent',
    window: appWindow,
    allowPhoto,
  });
  let endpoint: AgentEndpoint = { error: 'Starting…' };
  let server: McpHttpServer | null = null;

  /** The window that serves sessions, once it says so. */
  let window: WebContents | null = null;
  let windowReady: (() => void)[] = [];
  let nextCall = 1;
  const pending = new Map<number, Pending>();

  const changed = () => window?.send(CHANNELS.agents.changed);

  /** Where an agent's Claude Desktop extension is kept, until it is removed. */
  const extensionFolder = (id: string) => join(dataFolder, 'extensions', id);

  const list = (): PairedAgent[] =>
    pairings.list().map((pairing) => ({
      ...pairing,
      sessions: sessions.get(pairing.id) ?? 0,
      // An agent its Claude Desktop extension was made for runs there.
      app: existsSync(join(extensionFolder(pairing.id), EXTENSION_FILE_NAME))
        ? 'claude-desktop'
        : null,
      latency: latencies.get(pairing.id) ?? null,
      folders: files.folders(pairing.id),
    }));

  const waitForWindow = (): Promise<WebContents> => {
    if (window) return Promise.resolve(window);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('The photo window is not open.')),
        WINDOW_WAIT,
      );
      windowReady.push(() => {
        clearTimeout(timer);
        if (window) resolve(window);
      });
    });
  };

  const call = async (body: SessionCallBody): Promise<unknown> => {
    const target = await waitForWindow();
    const id = nextCall++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      target.send(CHANNELS.agents.call, { ...body, id } as SessionCall);
    });
  };

  ipcMain.on(CHANNELS.agents.reply, (_, reply: SessionReply) => {
    const waiting = pending.get(reply.id);
    if (!waiting) return;
    pending.delete(reply.id);
    if (reply.ok) waiting.resolve(reply.value);
    else
      waiting.reject(
        reply.auth ? new AuthError(reply.error) : new Error(reply.error),
      );
  });

  /** Sessions live in the window: when it goes, so do they. */
  const forgetWindow = () => {
    window = null;
    for (const { reject } of pending.values()) {
      reject(new Error('The photo window closed.'));
    }
    pending.clear();
    for (const pairing of pairings.list()) server?.closeAgent(pairing.id);
  };

  ipcMain.on(CHANNELS.agents.serve, (event, serving: boolean) => {
    if (!serving) {
      if (window === event.sender) forgetWindow();
      return;
    }
    if (window && window !== event.sender) forgetWindow();
    window = event.sender;
    event.sender.once('destroyed', () => {
      if (window === event.sender) forgetWindow();
    });
    const waiting = windowReady;
    windowReady = [];
    for (const ready of waiting) ready();
  });

  ipcMain.handle(CHANNELS.agents.endpoint, () => endpoint);
  ipcMain.handle(CHANNELS.agents.list, () => list());
  ipcMain.handle(CHANNELS.agents.pair, (_, name: string, mode: AgentMode) => {
    const { pairing, token } = pairings.add(
      String(name).slice(0, 60),
      modeOf(mode),
    );
    changed();
    return {
      agent: {
        ...pairing,
        sessions: 0,
        app: null,
        latency: null,
        folders: [],
      },
      token,
    };
  });
  ipcMain.handle(CHANNELS.agents.setMode, (_, id: string, mode: AgentMode) => {
    pairings.setMode(id, modeOf(mode));
    changed();
  });
  ipcMain.handle(CHANNELS.agents.unpair, (_, id: string) => {
    pairings.remove(id);
    files.forget(id);
    rmSync(extensionFolder(id), { recursive: true, force: true });
    server?.closeAgent(id);
    changed();
  });

  ipcMain.handle(CHANNELS.agents.addFolder, async (_, id: string) => {
    if (!pairings.get(id)) return null;
    const folder = await files.add(id);
    changed();
    return folder;
  });
  ipcMain.handle(
    CHANNELS.agents.removeFolder,
    (_, id: string, folder: string) => {
      files.remove(id, folder);
      changed();
    },
  );
  // The window asks on an agent's behalf; the agent must still be paired.
  const paired = (id: string) => {
    if (!pairings.get(id)) throw new Error('This agent is no longer paired.');
  };
  ipcMain.handle(
    CHANNELS.agents.openFile,
    (_, agentId: string, path: string) => {
      paired(agentId);
      return files.open(agentId, String(path));
    },
  );
  ipcMain.handle(
    CHANNELS.agents.openFolder,
    (
      _,
      agentId: string,
      path: string,
      options: { extensions: string[]; subfolders: boolean },
    ) => {
      paired(agentId);
      return files.openFolder(agentId, String(path), {
        extensions: (options?.extensions ?? []).map(String),
        subfolders: !!options?.subfolders,
      });
    },
  );
  ipcMain.handle(
    CHANNELS.agents.saveFile,
    (_, agentId: string, path: string, data: Uint8Array) => {
      paired(agentId);
      return files.save(agentId, String(path), data);
    },
  );

  // The token comes from the window, which shows it once; only a pairing's
  // token makes a file. The file stays in the data folder (Claude Desktop
  // reads it when the person clicks Install) and goes with the pairing.
  ipcMain.handle(
    CHANNELS.agents.installClaudeExtension,
    async (_, token: string) => {
      const agentId = pairings.authorize(String(token));
      if (!agentId) throw new Error('No agent is paired with this token.');
      if (!server) throw new Error(`Agents can't connect: ${endpoint.error}`);
      const folder = extensionFolder(agentId);
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      const file = join(folder, EXTENSION_FILE_NAME);
      writeFileSync(
        file,
        buildClaudeExtension({
          url: server.url,
          token: String(token),
          version: claudeExtension.version,
          server: claudeExtension.server(),
        }),
        { mode: 0o600 },
      );
      const problem = await claudeExtension.open(file);
      if (problem) throw new Error(problem);
      changed();
    },
  );

  // Claude Desktop on this Mac. Tests name where it is (or 'none').
  const claudeDesktop = () => {
    const place = testEnv('PHOTO_DESKTOP_CLAUDE_APP');
    return findClaudeDesktop(
      place === undefined
        ? {}
        : { places: place && place !== 'none' ? [place] : [] },
    );
  };
  ipcMain.handle(CHANNELS.agents.findClaudeDesktop, (): ClaudeDesktopCheck => {
    const { supported, installed } = claudeDesktop();
    return { supported, installed };
  });
  ipcMain.handle(CHANNELS.agents.openClaudeDesktop, async () => {
    const { path } = claudeDesktop();
    if (!path) throw new Error('Claude Desktop is not installed.');
    const problem = await claudeExtension.open(path);
    if (problem) throw new Error(problem);
  });

  /** Each session's notifications, as the window sends them. */
  const notices = new Map<string, ReturnType<typeof sessionNotices>>();
  ipcMain.on(
    CHANNELS.agents.notify,
    (event, { session, message }: { session: string; message: unknown }) => {
      if (event.sender !== window) return;
      notices.get(session)?.notify(message as JsonRpcNotification);
    },
  );

  const connect = async (agentId: string): Promise<HttpConnection> => {
    const session = crypto.randomUUID();
    const told = sessionNotices();
    notices.set(session, told);
    try {
      await call({ type: 'open', session, agentId });
    } catch (error) {
      notices.delete(session);
      throw error;
    }
    pairings.seen(agentId);
    return {
      handle: (message, notify) =>
        told.during(
          notify,
          async () =>
            (await call({
              type: 'message',
              session,
              message,
            })) as JsonRpcResponse | null,
        ),
      close: (how) => {
        notices.delete(session);
        if (window) {
          void call({ type: 'close', session, how }).catch(() => {});
        }
      },
      hangUp: (request) => {
        if (window) {
          void call({ type: 'hang-up', session, request }).catch(() => {});
        }
      },
    };
  };

  const ready = startMcpHttpServer({
    port,
    authorize: (token) => pairings.authorize(token),
    // Claude Desktop's extension asks this before it sends its token.
    prove: (key, nonce) => pairings.prove(key, nonce),
    connect,
    onSession({ type, agent }) {
      const open = Math.max(
        0,
        (sessions.get(agent) ?? 0) + (type === 'open' ? 1 : -1),
      );
      sessions.set(agent, open);
      if (!open) latencies.delete(agent);
      changed();
    },
    onLatency({ agent, ms }) {
      if (latencies.get(agent) === ms) return;
      latencies.set(agent, ms);
      changed();
    },
  }).then(
    (started) => {
      server = started;
      endpoint = { url: started.url };
      changed();
    },
    (error: NodeJS.ErrnoException) => {
      const taken = error.code === 'EADDRINUSE';
      endpoint = taken
        ? {
            error: `port ${port} is in use. Quit the other copy of the app, or whatever else uses that port.`,
            taken,
          }
        : { error: error.message };
      // Whatever holds the port hears the token of an agent that calls it
      // (Claude Code sends it every call): said in the log and the window.
      if (taken) {
        console.warn(
          `[agents] Port ${port} is held by something else: agents can't reach this app, and one that calls that port sends its token there.`,
        );
      }
      changed();
    },
  );

  return {
    ready,
    async stop() {
      await server?.close();
    },
  };
}
