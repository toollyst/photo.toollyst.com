import {
  type CallOutcome,
  type CallRecord,
  EDIT_META,
  RUN_META,
} from '@photo/director-mcp';
import { create } from 'zustand';

import { sentOf } from '../lib/sent';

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
  /**
   * About what its result gave the AI to read (tokens) and how many
   * pictures; 0 for a call from a script, whose result stays in the script.
   */
  sent: { tokens: number; pictures: number };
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

/** What an agent was given to read today: about how many tokens, and pictures. */
export type SentToday = { day: number; tokens: number; pictures: number };

const today = () => new Date().setHours(0, 0, 0, 0);

/**
 * Every tool call made in this window, newest last (the last 200), and
 * what each agent was given to read today (every call, not only those).
 */
export const useCallLog = create<{
  calls: LoggedCall[];
  sent: Record<string, SentToday>;
  record: (call: CallRecord) => LoggedCall;
}>()((set) => ({
  calls: [],
  sent: {},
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
      sent:
        typeof run === 'string'
          ? { tokens: 0, pictures: 0 }
          : sentOf(record.result),
    };
    set((state) => {
      const day = today();
      const was = state.sent[call.agentId];
      const before = was?.day === day ? was : { day, tokens: 0, pictures: 0 };
      return {
        calls: [...state.calls, call].slice(-KEEP),
        sent: {
          ...state.sent,
          [call.agentId]: {
            day,
            tokens: before.tokens + call.sent.tokens,
            pictures: before.pictures + call.sent.pictures,
          },
        },
      };
    });
    return call;
  },
}));

/** What an agent was given to read today (none yet: zeros). */
export function sentToday(sent: Record<string, SentToday>, agentId: string) {
  const now = sent[agentId];
  return now?.day === today() ? now : { day: today(), tokens: 0, pictures: 0 };
}
