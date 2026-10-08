/**
 * How much a paired agent may do: `ask` reads and looks, `propose` drafts
 * changes the person accepts, `auto` changes the photos directly.
 */
export type AgentMode = 'ask' | 'propose' | 'auto';

/** An outside agent the person paired with this app. */
export type PairedAgent = {
  id: string;
  /** What the person called it: "Claude Code". */
  name: string;
  mode: AgentMode;
  createdAt: number;
  /** When it last connected; null until it has. */
  lastSeenAt: number | null;
  /** How many sessions it has open now. */
  sessions: number;
  /**
   * Folders the person lets it read and write without asking. Anywhere
   * else, the app asks with the system's open or save dialog.
   */
  folders: string[];
};

/** A file the app read for an agent. */
export type AgentFile = {
  /** Where it was read from: the path asked for, or the one the person chose. */
  path: string;
  name: string;
  type: string;
  data: Uint8Array;
};

/** Where agents connect, or why they can't. */
export type AgentEndpoint =
  | { url: string; error?: undefined }
  | { url?: undefined; error: string };

/**
 * The window's side of the agents' sessions: the host opens one per agent
 * connection and passes its MCP messages through. `open` throws to refuse.
 * Messages are JSON-RPC objects; `message` resolves to the response, or null
 * for a notification.
 */
export type AgentSessions = {
  open(session: string, agentId: string): Promise<void>;
  message(session: string, message: unknown): Promise<unknown>;
  close(session: string): void;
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
   * Writes a file for an agent: at once inside its folders, else where the
   * person saves it in the save dialog. Resolves to the path written;
   * rejects when they cancel.
   */
  saveFile(agentId: string, path: string, data: Uint8Array): Promise<string>;
  /**
   * Hands Claude Desktop its extension (.mcpb) for the agent paired with
   * `token`: the host makes the file, keeps it on this computer and opens
   * it, so Claude Desktop offers to install it. Rejects when the token is
   * not a pairing's or nothing could open the file.
   */
  installClaudeExtension(token: string): Promise<void>;
  /** Told whenever the agents or their sessions change. Returns how to stop. */
  onChange(listener: () => void): () => void;
  /** Takes the sessions agents open, until the returned function is called. */
  serve(sessions: AgentSessions): () => void;
  /** Told when the app's own menu asks to show the connections. */
  onShowConnections(listener: () => void): () => void;
}
