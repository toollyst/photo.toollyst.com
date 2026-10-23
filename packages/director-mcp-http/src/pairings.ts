// The agents a person paired with the app (docs/ai-and-platform.md §1
// "연결과 승인"). Pairing an agent makes a token, shown once in the line the
// person pastes into the agent; only its hash is kept. Each pairing carries
// how much that agent may do (its mode), changed or removed at any time.
import { randomBytes, randomUUID } from 'node:crypto';

import type { Mode } from '@photo/director-mcp';

import { keyIdOf, proofOf, tokenHashOf } from './proof';

export type Pairing = {
  id: string;
  /** What the person called it: "Claude Code". */
  name: string;
  mode: Mode;
  createdAt: number;
  /** When it last opened a session; null until it has. */
  lastSeenAt: number | null;
};

type Kept = Pairing & { tokenHash: string };

/** Where the pairings are kept: a file in the app's data folder. */
export type PairingStorage = {
  read(): string | null;
  write(text: string): void;
};

export type Pairings = {
  list(): Pairing[];
  get(id: string): Pairing | null;
  /** Pairs a new agent. The token is returned only here. */
  add(name: string, mode: Mode): { pairing: Pairing; token: string };
  setMode(id: string, mode: Mode): void;
  remove(id: string): void;
  /** The pairing a token belongs to, or null. */
  authorize(token: string): string | null;
  /**
   * The app's answer to `nonce` for the pairing a client names by `key`
   * (./proof), so it knows the app before it sends the token; null when
   * no pairing has that key.
   */
  prove(key: string, nonce: string): string | null;
  /** Notes that the pairing opened a session now. */
  seen(id: string): void;
};

const MODES: readonly Mode[] = ['ask', 'propose', 'auto'];

const hash = tokenHashOf;

function load(storage: PairingStorage): Kept[] {
  try {
    const value: unknown = JSON.parse(storage.read() ?? '[]');
    if (!Array.isArray(value)) return [];
    return value.filter(
      (item): item is Kept =>
        typeof item?.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.tokenHash === 'string' &&
        MODES.includes(item.mode),
    );
  } catch {
    // A damaged file pairs nothing: agents pair again.
    return [];
  }
}

export function createPairings(storage: PairingStorage): Pairings {
  let kept = load(storage);
  const save = () => storage.write(JSON.stringify(kept, null, 2));
  const shown = ({ tokenHash: _, ...pairing }: Kept): Pairing => pairing;
  const update = (id: string, change: Partial<Kept>) => {
    kept = kept.map((item) => (item.id === id ? { ...item, ...change } : item));
    save();
  };

  return {
    list: () => kept.map(shown),
    get(id) {
      const item = kept.find((candidate) => candidate.id === id);
      return item ? shown(item) : null;
    },
    add(name, mode) {
      const token = `tlp_${randomBytes(24).toString('base64url')}`;
      const item: Kept = {
        id: randomUUID(),
        name: name.trim() || 'Agent',
        mode,
        createdAt: Date.now(),
        lastSeenAt: null,
        tokenHash: hash(token),
      };
      kept = [...kept, item];
      save();
      return { pairing: shown(item), token };
    },
    setMode: (id, mode) => update(id, { mode }),
    remove(id) {
      kept = kept.filter((item) => item.id !== id);
      save();
    },
    authorize(token) {
      const tokenHash = hash(token);
      return kept.find((item) => item.tokenHash === tokenHash)?.id ?? null;
    },
    prove(key, nonce) {
      const item = kept.find(({ tokenHash }) => keyIdOf(tokenHash) === key);
      return item ? proofOf(item.tokenHash, nonce) : null;
    },
    seen: (id) => update(id, { lastSeenAt: Date.now() }),
  };
}
