import {
  type CallOutcome,
  type CallRecord,
  EDIT_META,
  RUN_META,
} from '@photo/director-mcp';
import { create } from 'zustand';

/** One call of a tool, as kept: who, what and how it went. Never the photo. */
export type LoggedCall = {
  at: number;
  /** The agent's name and kind, as it connected. */
  by: string;
  /** Its client id: the paired agent's id for an outside agent. */
  agentId: string;
  kind: 'assistant' | 'external';
  tool: string;
  outcome: CallOutcome;
  /** What an edit did, as Undo names it ("Add Blur"); null for the rest. */
  did: string | null;
  /** The script it was called from (`run`), or null. */
  run: string | null;
};

const KEEP = 200;

const didOf = (record: CallRecord) => {
  const edit = record.result?._meta?.[EDIT_META];
  return typeof edit === 'object' &&
    edit !== null &&
    'label' in edit &&
    typeof edit.label === 'string'
    ? edit.label
    : null;
};

/** Every tool call made in this window, newest last (the last 200). */
export const useCallLog = create<{
  calls: LoggedCall[];
  record: (call: CallRecord) => LoggedCall;
}>()((set) => ({
  calls: [],
  record: (record) => {
    const run = record.meta[RUN_META];
    const call: LoggedCall = {
      at: Date.now(),
      by: record.caller.client.name,
      agentId: record.caller.client.id,
      kind: record.caller.client.kind,
      tool: record.tool,
      outcome: record.outcome,
      did: didOf(record),
      run: typeof run === 'string' ? run : null,
    };
    set((state) => ({ calls: [...state.calls, call].slice(-KEEP) }));
    return call;
  },
}));
