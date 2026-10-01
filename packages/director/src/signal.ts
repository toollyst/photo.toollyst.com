// Cancellation without the DOM lib. An `AbortSignal` is a `Signal`, so a
// window can pass its own; the director makes its own where it needs one.

export type Signal = {
  readonly aborted: boolean;
  readonly reason?: unknown;
  addEventListener(
    type: 'abort',
    listener: () => void,
    options?: { once?: boolean },
  ): void;
  removeEventListener(type: 'abort', listener: () => void): void;
};

/** A request was canceled: by the person, or by the client. */
export class CanceledError extends Error {
  constructor(message = 'Canceled.') {
    super(message);
    this.name = 'CanceledError';
  }
}

/** A signal and the function that fires it, like an `AbortController`. */
export function cancellation(): {
  signal: Signal;
  cancel(reason?: unknown): void;
} {
  const listeners = new Set<() => void>();
  const state: { aborted: boolean; reason: unknown } = {
    aborted: false,
    reason: undefined,
  };
  const signal: Signal = {
    get aborted() {
      return state.aborted;
    },
    get reason() {
      return state.reason;
    },
    addEventListener(_type, listener) {
      if (state.aborted) listener();
      else listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
  };
  return {
    signal,
    cancel(reason = new CanceledError()) {
      if (state.aborted) return;
      state.aborted = true;
      state.reason = reason;
      for (const listener of [...listeners]) listener();
      listeners.clear();
    },
  };
}

/** A signal that fires when any of `signals` does. */
export function anySignal(...signals: (Signal | undefined)[]): Signal {
  const { signal, cancel } = cancellation();
  for (const each of signals) {
    if (!each) continue;
    if (each.aborted) cancel(each.reason);
    else
      each.addEventListener('abort', () => cancel(each.reason), { once: true });
  }
  return signal;
}

/** Throws the signal's reason when it has fired. */
export function throwIfCanceled(signal: Signal | undefined) {
  if (!signal?.aborted) return;
  throw signal.reason instanceof Error ? signal.reason : new CanceledError();
}
