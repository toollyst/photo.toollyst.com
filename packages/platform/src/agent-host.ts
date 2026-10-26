/**
 * How much a paired agent may do: `ask` reads and looks, `propose` drafts
 * changes the person accepts, `auto` changes the photos directly.
 */
export type AgentMode = 'ask' | 'propose' | 'auto';

/**
 * The app an agent runs in, when this app knows it: Claude Desktop once
 * its extension was made for the pairing.
 */
export type AgentApp = 'claude-desktop';

/** An outside agent the person paired with this app. */
export type PairedAgent = {
  id: string;
  /** What the person called it: "Claude Code". */
  name: string;
  mode: AgentMode;
  createdAt: number;
  /** When it last connected; null until it has. */
  lastSeenAt: number | null;
  /**
   * How many sessions it has open now. A session ends when the agent says
   * so, or when the app it runs in goes away (its stream to this app drops).
   */
  sessions: number;
  /** The app it runs in, when known. */
  app: AgentApp | null;
  /**
   * How long its app took to answer this app's last ping, in ms; null while
   * no session can be pinged.
   */
  latency: number | null;
  /**
   * Folders the person lets it read and write without asking. Anywhere
   * else, the app asks with the system's open or save dialog.
   */
  folders: string[];
  /**
   * Whether it is told where photos were taken (a place said about them,
   * their files' GPS), in what it reads and in files it is given. On
   * unless the person turns it off; applies from its next call.
   */
  shareLocation: boolean;
};

/** A file the app read for an agent. */
export type AgentFile = {
  /** Where it was read from: the path asked for, or the one the person chose. */
  path: string;
  /** The file, which the device can find again (a work refers to it). */
  file: File;
};

/** A file as an app's host reads it, before it is a `File` in the window. */
export type AgentFileData = {
  path: string;
  name: string;
  type: string;
  data: Uint8Array;
  /** When it last changed, ms since 1970. */
  modified: number;
};

/** The files of a folder an agent may read, as `openFolder` lists them. */
export type AgentFolder = {
  /** The folder: the path asked for, or the one the person chose. */
  folder: string;
  /** Its files' full paths, in order. */
  paths: string[];
};

/** Claude Desktop on this computer, as far as the app can tell. */
export type ClaudeDesktopCheck = {
  /** This computer can run it: its system is new enough. */
  supported: boolean;
  installed: boolean;
};

/** Where agents connect, or why they can't. */
export type AgentEndpoint =
  | { url: string; error?: undefined; taken?: undefined }
  | {
      url?: undefined;
      error: string;
      /**
       * Something else holds the port: an agent that sends its token
       * there (Claude Code does, every call) gives it away.
       */
      taken?: boolean;
    };

/**
 * The window's side of the agents' sessions: the host opens one per agent
 * connection and passes its MCP messages through. `open` throws to refuse.
 * Messages are JSON-RPC objects; `message` resolves to the response, or null
 * for a notification. `notify` sends the agent the session's own
 * notifications (a call's progress) while its calls run.
 */
export type AgentSessions = {
  open(
    session: string,
    agentId: string,
    notify: (message: unknown) => void,
  ): Promise<void>;
  message(session: string, message: unknown): Promise<unknown>;
  /**
   * Ends a session: cancels what it is running or, `finish` (the agent
   * hung up), lets that finish.
   */
  close(session: string, how?: 'cancel' | 'finish'): void;
  /** The agent hung up on request `request` of a session: it finishes, the person told. */
  hangUp(session: string, request: string | number): void;
};

/**
 * Outside agents (Claude Code, Claude Desktop) reaching this window over
 * MCP. Only the desktop app has one: it listens on localhost and keeps the
 * pairings. The web has none, so there the editor has no agents at all.
 */
export interface AgentHost {
  endpoint(): Promise<AgentEndpoint>;
  agents(): Promise<PairedAgent[]>;
  /** Pairs a new agent. The token is given only here, to show once. */
  pair(
    name: string,
    mode: AgentMode,
  ): Promise<{ agent: PairedAgent; token: string }>;
  setMode(id: string, mode: AgentMode): Promise<void>;
  /** Tells it where photos were taken, or keeps that from it. */
  setShareLocation(id: string, share: boolean): Promise<void>;
  /** Removes a pairing and ends its sessions. */
  unpair(id: string): Promise<void>;
  /**
   * Asks the person to pick a folder the agent may use without asking.
   * Resolves to the folder, or null when they cancel.
   */
  addFolder(id: string): Promise<string | null>;
  removeFolder(id: string, folder: string): Promise<void>;
  /**
   * Reads a file for an agent: at once inside its folders, else only if the
   * person picks it in the open dialog. Rejects when they don't.
   */
  openFile(agentId: string, path: string): Promise<AgentFile>;
  /**
   * The files in a folder for an agent (Lightroom's Import from a folder):
   * at once inside its folders, else only the folder the person picks in
   * the folder dialog, whose files it may then read until the app quits.
   * Those whose names end in one of `extensions`, in its subfolders too
   * when `subfolders`, in order of their paths. Rejects when they cancel.
   */
  openFolder(
    agentId: string,
    path: string,
    options: { extensions: string[]; subfolders: boolean },
  ): Promise<AgentFolder>;
  /**
   * Writes a file for an agent: at once inside its folders, else where the
   * person saves it in the save dialog. Resolves to the path written;
   * rejects when they cancel. A Blob, not one buffer: an Export can be
   * larger than a buffer holds (a PSB past 2 GB, RT-188).
   */
  saveFile(agentId: string, path: string, data: Blob): Promise<string>;
  /**
   * Hands Claude Desktop its extension (.mcpb) for the agent paired with
   * `token`: the host makes the file, keeps it on this computer and opens
   * it, so Claude Desktop offers to install it. Rejects when the token is
   * not a pairing's or nothing could open the file.
   */
  installClaudeExtension(token: string): Promise<void>;
  /** Whether Claude Desktop is installed, and whether this computer runs it. */
  findClaudeDesktop(): Promise<ClaudeDesktopCheck>;
  /**
   * Opens Claude Desktop, or brings it forward. Rejects when it is not
   * installed or did not open.
   */
  openClaudeDesktop(): Promise<void>;
  /** Told whenever the agents or their sessions change. Returns how to stop. */
  onChange(listener: () => void): () => void;
  /** Takes the sessions agents open, until the returned function is called. */
  serve(sessions: AgentSessions): () => void;
  /** Told when the app's own menu asks to show the connections. */
  onShowConnections(listener: () => void): () => void;
}
