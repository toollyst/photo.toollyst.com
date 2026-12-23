// Outside agents, the app's half (docs/ai-and-platform.md §5): the pairings
// in the data folder, the localhost MCP endpoint, and the sessions passed to
// the window, whose Director answers them. The window serves sessions once
// it has started; until then a new session waits for it a little.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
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
import {
  findClaudeDesktop,
  writeWholeSync,
} from '@photo/platform-desktop/main';
import type { BrowserWindow, WebContents } from 'electron';

import { createAgentFiles } from './agent-files';
import { createAgentSettings } from './agent-settings';
import {
  CHANNELS,
  type SessionCall,
  type SessionCallBody,
  type SessionReply,
} from './channels';
import { handle, listen } from './ipc';
import { addPartWrite } from './part-writes';
import { testEnv } from './test-env';

/** The port agents are told: fixed, so their setup keeps working. */
export const MCP_PORT = 17468;

/** How long a new session waits for the window to be ready. */
const WINDOW_WAIT = 15_000;

/**
 * How long a Claude Desktop extension made for an agent (the token in it)
 * stays on the disk: time to click Install there, which copies it.
 */
const EXTENSION_KEPT_MS = 15 * 60_000;

/** The note in an agent's extension folder that one was made for Claude Desktop. */
const MADE_NOTE = 'claude-desktop';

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
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    },
    // Whole or not at all: beside it, on the disk, then swapped in.
    write: (text) => writeWholeSync(file, text, 0o600),
    // A damaged file is kept beside it (only the owner reads it).
    setAside() {
      copyFileSync(file, join(dataFolder, `agents.damaged-${Date.now()}.json`));
    },
  });
  const sessions = new Map<string, number>();
  /** How long each agent's app took to answer the last ping, ms. */
  const latencies = new Map<string, number>();
  const settings = createAgentSettings(dataFolder);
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

  /**
   * An agent's Claude Desktop folder: the note that its extension was made
   * (kept until the pairing is removed), and the extension itself only
   * while the person may still click Install (it holds the token).
   */
  const extensionFolder = (id: string) => join(dataFolder, 'extensions', id);
  const madeFor = (id: string) => join(extensionFolder(id), MADE_NOTE);
  const extensionsRoot = join(dataFolder, 'extensions');
  // Extensions a quit app left behind (their time ran out with it) go now.
  for (const id of existsSync(extensionsRoot)
    ? readdirSync(extensionsRoot)
    : []) {
    rmSync(join(extensionsRoot, id, EXTENSION_FILE_NAME), { force: true });
  }
  /** How long a made extension (and the token in it) stays on the disk. */
  const extensionKept =
    Number(testEnv('PHOTO_DESKTOP_EXTENSION_KEPT_MS')) || EXTENSION_KEPT_MS;
  const extensionTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const list = (): PairedAgent[] =>
    pairings.list().map((pairing) => ({
      ...pairing,
      sessions: sessions.get(pairing.id) ?? 0,
      // An agent its Claude Desktop extension was made for runs there.
      app: existsSync(madeFor(pairing.id)) ? 'claude-desktop' : null,
      latency: latencies.get(pairing.id) ?? null,
      folders: files.folders(pairing.id),
      shareLocation: settings.shareLocation(pairing.id),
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

  listen(CHANNELS.agents.reply, (event, reply: SessionReply) => {
    // Only the window serving the sessions answers their calls.
    if (event.sender !== window) return;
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

  listen(CHANNELS.agents.serve, (event, serving: boolean) => {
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

  handle(CHANNELS.agents.endpoint, () => endpoint);
  handle(CHANNELS.agents.list, () => list());
  handle(CHANNELS.agents.pair, (_, name: string, mode: AgentMode) => {
    // The name whole (was cut at 60): the pairings keep it as given.
    const { pairing, token } = pairings.add(String(name), modeOf(mode));
    changed();
    return {
      agent: {
        ...pairing,
        sessions: 0,
        app: null,
        latency: null,
        folders: [],
        shareLocation: settings.shareLocation(pairing.id),
      },
      token,
    };
  });
  handle(CHANNELS.agents.setMode, (_, id: string, mode: AgentMode) => {
    pairings.setMode(id, modeOf(mode));
    changed();
  });
  // Only a yes or a no, for an agent still paired: anything else changes nothing.
  handle(CHANNELS.agents.setShareLocation, (_, id: string, share: boolean) => {
    if (typeof share !== 'boolean' || !pairings.get(id)) return;
    settings.setShareLocation(id, share);
    changed();
  });
  handle(CHANNELS.agents.unpair, (_, id: string) => {
    pairings.remove(id);
    files.forget(id);
    settings.forget(id);
    clearTimeout(extensionTimers.get(id));
    extensionTimers.delete(id);
    rmSync(extensionFolder(id), { recursive: true, force: true });
    server?.closeAgent(id);
    changed();
  });

  handle(CHANNELS.agents.addFolder, async (_, id: string) => {
    if (!pairings.get(id)) return null;
    const folder = await files.add(id);
    changed();
    return folder;
  });
  handle(CHANNELS.agents.removeFolder, (_, id: string, folder: string) => {
    files.remove(id, folder);
    changed();
  });
  // The window asks on an agent's behalf; the agent must still be paired.
  const paired = (id: string) => {
    if (!pairings.get(id)) throw new Error('This agent is no longer paired.');
  };
  handle(CHANNELS.agents.openFile, (_, agentId: string, path: string) => {
    paired(agentId);
    return files.open(agentId, String(path));
  });
  handle(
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
  handle(
    CHANNELS.agents.saveFile,
    async (event, agentId: string, path: string) => {
      paired(agentId);
      const saving = await files.save(agentId, String(path));
      return {
        id: addPartWrite(event.sender, saving.whole),
        path: saving.path,
      };
    },
  );

  // The token comes from the window, which shows it once; only a pairing's
  // token makes a file. The file holds the token in plain text, so it stays
  // in the data folder only as long as the person may click Install in
  // Claude Desktop (which copies it then); clicking the app's button again
  // makes it again while the window still shows the token. It goes with
  // the pairing too, and when the app starts again.
  handle(CHANNELS.agents.installClaudeExtension, async (_, token: string) => {
    const agentId = pairings.authorize(String(token));
    if (!agentId) throw new Error('No agent is paired with this token.');
    if (!server) throw new Error(`Agents can't connect: ${endpoint.error}`);
    const folder = extensionFolder(agentId);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    writeFileSync(madeFor(agentId), '', { mode: 0o600 });
    const file = join(folder, EXTENSION_FILE_NAME);
    clearTimeout(extensionTimers.get(agentId));
    const timer = setTimeout(() => {
      extensionTimers.delete(agentId);
      rmSync(file, { force: true });
    }, extensionKept);
    timer.unref();
    extensionTimers.set(agentId, timer);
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
  });

  // Claude Desktop on this Mac. Tests name where it is (or 'none'), and
  // run as on a Mac new enough for it, whatever they run on.
  const claudeDesktop = () => {
    const place = testEnv('PHOTO_DESKTOP_CLAUDE_APP');
    return findClaudeDesktop(
      place === undefined
        ? {}
        : {
            platform: 'darwin',
            osRelease: '25.0.0',
            places: place && place !== 'none' ? [place] : [],
          },
    );
  };
  handle(CHANNELS.agents.findClaudeDesktop, (): ClaudeDesktopCheck => {
    const { supported, installed } = claudeDesktop();
    return { supported, installed };
  });
  handle(CHANNELS.agents.openClaudeDesktop, async () => {
    const { path } = claudeDesktop();
    if (!path) throw new Error('Claude Desktop is not installed.');
    const problem = await claudeExtension.open(path);
    if (problem) throw new Error(problem);
  });

  /** Each session's notifications, as the window sends them. */
  const notices = new Map<string, ReturnType<typeof sessionNotices>>();
  listen(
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
