// Runs Claude Code headless (`claude -p`) on one task, connected to the app
// only: no built-in tools, no settings of the person's, nothing saved. The
// MCP server comes from a config file made for the run; the person's own
// Claude configuration is never read or written.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** The server's name in the config: tools are `mcp__toollyst-photo__<name>`. */
export const SERVER = 'toollyst-photo';

/** Said to the model besides the task: nobody is there to answer. */
const HEADLESS =
  'You are running unattended: nobody can answer questions or approve anything. Do the whole task with the tools you have, then say in one line what you did.';

export type TokenCount = {
  /** Input not read from the cache. */
  input: number;
  cacheCreation: number;
  cacheRead: number;
  output: number;
};

export type ClaudeRun = {
  /** The main model, as Claude Code reported it. */
  model: string | null;
  /** Every model that answered (a small one may help), with its tokens. */
  models: Record<string, TokenCount & { costUSD: number }>;
  /** All models together. */
  tokens: TokenCount;
  costUSD: number | null;
  turns: number | null;
  durationMs: number;
  /** How Claude Code ended: success, error_max_turns, … or timeout. */
  ending: string;
  /** Whether the MCP server was connected when the run started. */
  connected: boolean;
  /** The app's tools called, in order (without the mcp__ prefix). */
  calls: string[];
  /** Calls whose result was an error. */
  failedCalls: number;
  /** Each failed call: the tool, and the start of what it answered. */
  failures: { tool: string; said: string }[];
  /** The model's last words. */
  said: string;
  /** The model saw this many tools at the start. */
  toolsListed: number;
};

const zero = (): TokenCount => ({
  input: 0,
  cacheCreation: 0,
  cacheRead: 0,
  output: 0,
});

type Event = {
  type: string;
  subtype?: string;
  model?: string;
  tools?: string[];
  mcp_servers?: { name: string; status: string }[];
  message?: {
    id?: string;
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
      cache_read_input_tokens?: number;
      cache_creation_input_tokens?: number;
    };
    content?: {
      type: string;
      id?: string;
      name?: string;
      tool_use_id?: string;
      is_error?: boolean;
      content?: string | { type: string; text?: string }[];
    }[];
  };
  result?: string;
  num_turns?: number;
  total_cost_usd?: number;
  duration_ms?: number;
  is_error?: boolean;
  modelUsage?: Record<
    string,
    {
      inputTokens: number;
      outputTokens: number;
      cacheReadInputTokens: number;
      cacheCreationInputTokens: number;
      costUSD: number;
    }
  >;
};

/** Reads Claude Code's stream-json output into one run's numbers. */
export function readRun(lines: string[], durationMs: number): ClaudeRun {
  const run: ClaudeRun = {
    model: null,
    models: {},
    tokens: zero(),
    costUSD: null,
    turns: null,
    durationMs,
    ending: 'no result',
    connected: false,
    calls: [],
    failedCalls: 0,
    failures: [],
    said: '',
    toolsListed: 0,
  };
  const prefix = `mcp__${SERVER}__`;
  // Each answer's usage, for a run cut off before Claude Code's own totals.
  const answers = new Map<string, TokenCount>();
  let totals = false;
  const toolOfCall = new Map<string, string>();
  for (const line of lines) {
    let event: Event;
    try {
      event = JSON.parse(line) as Event;
    } catch {
      continue;
    }
    if (event.type === 'system' && event.subtype === 'init') {
      run.model = event.model ?? null;
      run.connected =
        event.mcp_servers?.some(
          (server) => server.name === SERVER && server.status === 'connected',
        ) ?? false;
      run.toolsListed =
        event.tools?.filter((name) => name.startsWith(prefix)).length ?? 0;
    }
    const usage = event.message?.usage;
    if (event.type === 'assistant' && event.message?.id && usage) {
      answers.set(event.message.id, {
        input: usage.input_tokens ?? 0,
        cacheCreation: usage.cache_creation_input_tokens ?? 0,
        cacheRead: usage.cache_read_input_tokens ?? 0,
        output: usage.output_tokens ?? 0,
      });
    }
    for (const part of event.message?.content ?? []) {
      if (event.type === 'assistant' && part.type === 'tool_use' && part.name) {
        const tool = part.name.replace(prefix, '');
        run.calls.push(tool);
        if (part.id) toolOfCall.set(part.id, tool);
      }
      if (
        event.type === 'user' &&
        part.type === 'tool_result' &&
        part.is_error
      ) {
        run.failedCalls += 1;
        const said =
          typeof part.content === 'string'
            ? part.content
            : (part.content ?? []).map((each) => each.text ?? '').join(' ');
        run.failures.push({
          tool: toolOfCall.get(part.tool_use_id ?? '') ?? 'unknown',
          said: said.slice(0, 300),
        });
      }
    }
    if (event.type === 'result') {
      run.ending = event.subtype ?? 'result';
      run.said = event.result ?? '';
      run.turns = event.num_turns ?? null;
      run.costUSD = event.total_cost_usd ?? null;
      if (event.duration_ms) run.durationMs = event.duration_ms;
      totals = true;
      for (const [model, usage] of Object.entries(event.modelUsage ?? {})) {
        const count = {
          input: usage.inputTokens,
          cacheCreation: usage.cacheCreationInputTokens,
          cacheRead: usage.cacheReadInputTokens,
          output: usage.outputTokens,
        };
        run.models[model] = { ...count, costUSD: usage.costUSD };
        for (const key of Object.keys(count) as (keyof TokenCount)[]) {
          run.tokens[key] += count[key];
        }
      }
    }
  }
  if (!totals) {
    for (const count of answers.values()) {
      for (const key of Object.keys(count) as (keyof TokenCount)[]) {
        run.tokens[key] += count[key];
      }
    }
  }
  return run;
}

/**
 * Runs one prompt against the app's MCP endpoint. Resolves when Claude Code
 * ends, or kills it at `timeoutMs` (the run then ends "timeout").
 */
export async function runClaude({
  prompt,
  url,
  token,
  maxTurns,
  timeoutMs,
  log,
}: {
  prompt: string;
  url: string;
  token: string;
  maxTurns: number;
  timeoutMs: number;
  /** Where the raw stream goes, for a closer look later. */
  log: string;
}): Promise<ClaudeRun> {
  // An empty folder: no CLAUDE.md, no project settings, nothing to read.
  const cwd = mkdtempSync(join(tmpdir(), 'photo-bench-claude-'));
  const config = join(cwd, 'mcp.json');
  writeFileSync(
    config,
    JSON.stringify({
      mcpServers: {
        [SERVER]: {
          type: 'http',
          url,
          headers: { Authorization: `Bearer ${token}` },
        },
      },
    }),
    { mode: 0o600 },
  );
  const args = [
    '-p',
    prompt,
    '--mcp-config',
    config,
    '--strict-mcp-config',
    // No built-in tools (no shell, no files): only the app's.
    '--tools',
    '',
    '--allowedTools',
    `mcp__${SERVER}`,
    '--permission-mode',
    'dontAsk',
    // None of the person's settings, hooks or memory files.
    '--setting-sources',
    '',
    '--no-session-persistence',
    '--append-system-prompt',
    HEADLESS,
    '--max-turns',
    String(maxTurns),
    '--output-format',
    'stream-json',
    '--verbose',
  ];
  if (process.env.BENCH_MODEL) args.push('--model', process.env.BENCH_MODEL);

  const started = Date.now();
  const lines: string[] = [];
  let ending: string | null = null;
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.env.BENCH_CLAUDE ?? 'claude', args, {
      cwd,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let rest = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (text: string) => {
      const parts = (rest + text).split('\n');
      rest = parts.pop() ?? '';
      lines.push(...parts.filter(Boolean));
    });
    let errors = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (text: string) => {
      errors += text;
    });
    const timer = setTimeout(() => {
      ending = 'timeout';
      child.kill('SIGTERM');
      setTimeout(() => child.kill('SIGKILL'), 5_000);
    }, timeoutMs);
    child.on('error', reject);
    child.on('close', () => {
      clearTimeout(timer);
      if (rest) lines.push(rest);
      writeFileSync(log, `${lines.join('\n')}\n`);
      if (errors.trim()) writeFileSync(`${log}.stderr`, errors);
      resolve();
    });
  });
  const run = readRun(lines, Date.now() - started);
  if (ending) run.ending = ending;
  return run;
}
