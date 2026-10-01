import type { CallOutcome, CallRecord } from '@photo/director';
import { create } from 'zustand';

/** One call of a tool, as kept: who, what and how it went. Never the photo. */
export type LoggedCall = {
  at: number;
  /** The agent's name and kind, as it connected. */
  by: string;
  kind: 'assistant' | 'external';
  tool: string;
  outcome: CallOutcome;
};

const KEEP = 200;

/** Every tool call made in this window, newest last (the last 200). */
export const useCallLog = create<{
  calls: LoggedCall[];
  record: (call: CallRecord) => void;
}>()((set) => ({
  calls: [],
  record: ({ caller, tool, outcome }) =>
    set((state) => ({
      calls: [
        ...state.calls,
        {
          at: Date.now(),
          by: caller.client.name,
          kind: caller.client.kind,
          tool,
          outcome,
        },
      ].slice(-KEEP),
    })),
}));
