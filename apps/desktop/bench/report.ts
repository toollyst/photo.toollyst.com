// The bench's results: one file per task in results/<run>/, and the run's
// summary (JSON, and a Markdown table for docs/bench/README.md).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ClaudeRun } from './claude';
import { TASKS } from './tasks';

export type TaskResult = ClaudeRun & {
  task: string;
  title: string;
  prompt: string;
  /** The checker found nothing wrong. */
  ok: boolean;
  problems: string[];
  /**
   * Every `check` finding on every open photo at the end, whatever the
   * checker counts: a run can be judged again when the checker changes.
   */
  findings?: { photoId: string; findings: unknown[] }[];
  consoleErrors: string[];
};

/** This run's folder; global-setup.ts names the run. */
export const resultsFolder = () =>
  join(__dirname, 'results', process.env.BENCH_RUN ?? 'unnamed');

const thousands = (count: number) => `${(count / 1000).toFixed(1)}k`;

/** Calls by tool, most used first: "add_layer×7, check×2". */
const callsOf = (calls: string[]) => {
  const counts = new Map<string, number>();
  for (const name of calls) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => (count > 1 ? `${name}×${count}` : name))
    .join(', ');
};

/** All input the model read: fresh, written to the cache, read from it. */
const inputOf = (result: TaskResult) =>
  result.tokens.input + result.tokens.cacheCreation + result.tokens.cacheRead;

/** The tasks in the order they are listed. */
const order = (id: string) => TASKS.findIndex((task) => task.id === id);

export function summarize(folder: string) {
  if (!existsSync(folder)) return null;
  const results = readdirSync(folder)
    .filter((name) => name.endsWith('.json') && name !== 'summary.json')
    .map(
      (name) =>
        JSON.parse(readFileSync(join(folder, name), 'utf8')) as TaskResult,
    )
    .sort((a, b) => order(a.task) - order(b.task));
  if (!results.length) return null;
  const sum = (of: (result: TaskResult) => number) =>
    results.reduce((total, result) => total + of(result), 0);
  const totals = {
    tasks: results.length,
    done: results.filter((result) => result.ok).length,
    input: sum(inputOf),
    cacheRead: sum((result) => result.tokens.cacheRead),
    output: sum((result) => result.tokens.output),
    calls: sum((result) => result.calls.length),
    turns: sum((result) => result.turns ?? 0),
    costUSD: sum((result) => result.costUSD ?? 0),
    seconds: sum((result) => result.durationMs / 1000),
  };
  const models = [
    ...new Set(results.map((result) => result.model ?? 'unknown')),
  ];
  const row = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;
  const markdown = [
    `Run ${folder.split('/').at(-1)}, model ${models.join(', ')}, ${[...new Set(results.map((result) => result.toolsListed))].join('/')} MCP tools listed, ${totals.done}/${totals.tasks} done.`,
    '',
    row([
      'Task',
      'Done',
      'Input tokens',
      'of which cache read',
      'Output tokens',
      'Turns',
      'MCP calls (failed)',
      'Cost (USD)',
      'Time (s)',
    ]),
    row(['---', '---', '---:', '---:', '---:', '---:', '---:', '---:', '---:']),
    ...results.map((result) =>
      row([
        result.task,
        result.ok
          ? 'yes'
          : result.ending === 'success'
            ? 'no'
            : `no (${result.ending})`,
        thousands(inputOf(result)),
        thousands(result.tokens.cacheRead),
        thousands(result.tokens.output),
        result.turns ?? '–',
        `${result.calls.length} (${result.failedCalls})`,
        result.costUSD === null ? '–' : result.costUSD.toFixed(2),
        Math.round(result.durationMs / 1000),
      ]),
    ),
    row([
      '**Total**',
      `**${totals.done}/${totals.tasks}**`,
      `**${thousands(totals.input)}**`,
      `**${thousands(totals.cacheRead)}**`,
      `**${thousands(totals.output)}**`,
      `**${totals.turns}**`,
      `**${totals.calls}**`,
      `**${totals.costUSD.toFixed(2)}**`,
      `**${Math.round(totals.seconds)}**`,
    ]),
    '',
    'Calls per task:',
    '',
    ...results.map(
      (result) =>
        `- ${result.task}: ${callsOf(result.calls) || 'none'}${result.failures?.length ? `. Failed: ${callsOf(result.failures.map((failure) => failure.tool))}` : ''}${result.ok ? '' : `. Not done: ${result.problems.join('; ')}`}`,
    ),
  ].join('\n');
  const summary = { models, totals, results };
  writeFileSync(
    join(folder, 'summary.json'),
    `${JSON.stringify(summary, null, 2)}\n`,
  );
  writeFileSync(join(folder, 'summary.md'), `${markdown}\n`);
  return { summary, markdown };
}
