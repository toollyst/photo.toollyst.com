// The agents a person paired with the app (docs/ai-and-platform.md §1
// "연결과 승인"). Pairing an agent makes a token, shown once in the line the
// person pastes into the agent; only its hash is kept. Each pairing carries
// how much that agent may do (its mode) and whether it is told where photos
// were taken, changed or removed at any time.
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
  /** Whether it is told where photos were taken; on unless turned off. */
  shareLocation: boolean;
};

type Kept = Pairing & { tokenHash: string };

/** Where the pairings are kept: a file in the app's data folder. */
export type PairingStorage = {
  /** The file's text; null when there is none. Throws when it can't be read. */
  read(): string | null;
  /** Replaces the file whole (never half written). */
  write(text: string): void;
  /** Keeps a copy of the file as it is beside it, before it is written over. */
  setAside(): void;
};

export type Pairings = {
  list(): Pairing[];
  get(id: string): Pairing | null;
  /** Pairs a new agent. The token is returned only here. */
  add(name: string, mode: Mode): { pairing: Pairing; token: string };
  setMode(id: string, mode: Mode): void;
  setShareLocation(id: string, share: boolean): void;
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

const isKept = (item: unknown): item is Kept => {
  const each = item as Partial<Kept> | null;
  return (
    typeof each?.id === 'string' &&
    typeof each.name === 'string' &&
    typeof each.tokenHash === 'string' &&
    MODES.includes(each.mode as Mode)
  );
};

/** The pairings kept, and whether the file didn't read whole (damaged). */
function load(storage: PairingStorage): { kept: Kept[]; damaged: boolean } {
  try {
    const text = storage.read();
    if (text === null) return { kept: [], damaged: false };
    const value: unknown = JSON.parse(text);
    if (!Array.isArray(value)) return { kept: [], damaged: true };
    const kept = value.filter(isKept);
    return { kept, damaged: kept.length < value.length };
  } catch {
    // A damaged file pairs nothing: agents pair again.
    return { kept: [], damaged: true };
  }
}

export function createPairings(storage: PairingStorage): Pairings {
  const loaded = load(storage);
  let kept = loaded.kept;
  // A damaged file is kept aside before anything is written over it; one
  // that can't be is never written over (pairings last until the app quits).
  let writable = true;
  if (loaded.damaged) {
    try {
      storage.setAside();
    } catch {
      writable = false;
    }
  }
  const save = () => {
    if (writable) storage.write(JSON.stringify(kept, null, 2));
  };
  const shown = ({ tokenHash: _, ...pairing }: Kept): Pairing => ({
    ...pairing,
    shareLocation: pairing.shareLocation !== false,
  });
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
        shareLocation: true,
        tokenHash: hash(token),
      };
      kept = [...kept, item];
      save();
      return { pairing: shown(item), token };
    },
    setMode: (id, mode) => update(id, { mode }),
    setShareLocation: (id, share) => update(id, { shareLocation: share }),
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
