import type { Browser, Page } from '@playwright/test';

import { expect } from '../fixtures';

/*
 * What a drag, or anything done, costs the window, by the browser's own
 * trace of its thread: what a worker does is not in it.
 */

type TraceEvent = {
  name: string;
  ph: string;
  ts: number;
  dur?: number;
  pid: number;
  tid: number;
  args?: { data?: { type?: string }; name?: string };
};

/** The tasks of the page's own thread while `act` runs, and when the pointer moved or a key went down, in ms. */
export async function traced(
  browser: Browser,
  page: Page,
  act: () => Promise<void>,
) {
  await browser.startTracing(page, {
    categories: ['toplevel', 'devtools.timeline', '__metadata'],
  });
  await act();
  const { traceEvents } = JSON.parse(
    (await browser.stopTracing()).toString(),
  ) as { traceEvents: TraceEvent[] };
  const moves = traceEvents.filter(
    ({ name, args }) =>
      name === 'EventDispatch' &&
      /^(pointermove|keydown)$/.test(args?.data?.type ?? ''),
  );
  const main = new Set(
    traceEvents
      .filter(
        ({ name, args }) =>
          name === 'thread_name' && args?.name === 'CrRendererMain',
      )
      .map(({ pid, tid }) => `${pid} ${tid}`),
  );
  // The page's own process: where those came.
  const mine = moves[0] ? `${moves[0].pid} ${moves[0].tid}` : null;
  const tasks = traceEvents
    .filter(
      ({ name, pid, tid, dur }) =>
        name.endsWith('RunTask') &&
        dur !== undefined &&
        (mine ? `${pid} ${tid}` === mine : main.has(`${pid} ${tid}`)),
    )
    .map(({ ts, dur }) => ({ at: ts / 1000, took: (dur ?? 0) / 1000 }))
    .sort((a, b) => a.at - b.at);
  return {
    tasks,
    moves: moves.map(({ ts }) => ts / 1000).sort((a, b) => a - b),
  };
}

export const share = (sorted: number[], of: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * of))] ?? 0;

/** What each move cost the window until the next: told, and within the budget. */
export function tellMoves(
  what: string,
  { tasks, moves }: Awaited<ReturnType<typeof traced>>,
  /** Whether each move has the budget, too, or only the longest task. */
  { budget = true }: { budget?: boolean } = {},
) {
  const each = moves.map((from, i) => {
    const to = moves[i + 1] ?? from + 16;
    return tasks
      .filter(({ at, took }) => at + took > from && at < to)
      .reduce((sum, { took }) => sum + took, 0);
  });
  const sorted = [...each].sort((a, b) => a - b);
  const longest = Math.max(...tasks.map(({ took }) => took));
  const [mid, p95] = [share(sorted, 0.5), share(sorted, 0.95)];
  console.log(
    `${what}: ${moves.length} moves, median ${mid.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, longest task ${longest.toFixed(1)} ms`,
  );
  if (budget) expect.soft(p95, `${what}: p95 of a move`).toBeLessThan(16);
  expect.soft(longest, `${what}: the longest task`).toBeLessThan(50);
}
