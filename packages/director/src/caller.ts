// Who is asking (docs/ai-and-platform.md §5). There is no sign-in, but
// every request is made as if there were: a connection proves who it is
// once, and everything it sends is that Caller's. If sign-in ever comes,
// only where the principal comes from changes.

/** The person behind a request. Local for now: the person at this device. */
export type Principal = { userId: string };

/**
 * What a caller may do. A tool needs one scope; a connection has a set.
 * - `read`: look at the open photos, their layers, the tools and recipes.
 * - `render`: render a photo to look at. This is when pixels leave the editor.
 * - `propose`: draft changes that the person accepts or discards.
 * - `write`: change the photos directly.
 */
export const SCOPES = ['read', 'render', 'propose', 'write'] as const;
export type Scope = (typeof SCOPES)[number];

/**
 * How much an agent may do on its own (docs/ai-and-platform.md §1 "연결과
 * 승인"): `ask` only reads and renders, `propose` (the default) drafts
 * changes the person accepts, `auto` changes the photos directly.
 */
export type Mode = 'ask' | 'propose' | 'auto';

/** The scopes a mode gives a caller. */
export function scopesFor(mode: Mode): Scope[] {
  switch (mode) {
    case 'ask':
      return ['read', 'render'];
    case 'propose':
      return ['read', 'render', 'propose'];
    case 'auto':
      return ['read', 'render', 'propose', 'write'];
  }
}

/** The program on the other end of a connection. */
export type ClientInfo = {
  /** Stable for the connection: a conversation, or a pairing. */
  id: string;
  /**
   * `assistant`: the AI panel of this editor.
   * `external`: another agent (Claude Desktop, Claude Code …) over MCP.
   * The director treats them alike; the kind is for consent and the record.
   */
  kind: 'assistant' | 'external';
  /** For people: "Assistant", or the outside agent's own name. */
  name: string;
};

/** An authenticated connection's identity: who, through what, allowed to do what. */
export type Caller = {
  principal: Principal;
  client: ClientInfo;
  scopes: Scope[];
};

/** A connection's credential was missing, wrong, expired or revoked. */
export class AuthError extends Error {
  constructor(message = 'The connection could not be authenticated.') {
    super(message);
    this.name = 'AuthError';
  }
}
