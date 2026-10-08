import type { Making } from '@photo/engine-director';

import type { HistoryEntry } from '../../../entities/photo';

/**
 * How a photo was made, read from its undo history: each entry is one
 * moment, with the document right after it. An agent's notes on the entries
 * make it a making by AI, with the person's request (`asked`); none, by
 * hand. The marching ants (`area`) aren't part of the picture and stay out.
 * Null when nothing was done yet.
 */
export function makingFromHistory(
  entries: readonly HistoryEntry[],
  asked?: string,
): Making | null {
  if (!entries.length) return null;
  const byAi = entries.some((entry) => entry.note);
  return {
    by: byAi ? 'ai' : 'hand',
    ...(byAi && asked ? { asked } : {}),
    steps: entries.map(({ label, note, after }) => {
      const { area: _, ...document } = after;
      return {
        label,
        ...(note?.tool ? { tool: note.tool } : {}),
        ...(note?.say ? { say: note.say } : {}),
        document: structuredClone(document),
      };
    }),
  };
}
