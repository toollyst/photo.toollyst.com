// One script instead of many calls (docs/desktop-strategy.md §1, C0): an
// agent sends a short JavaScript body that calls the other tools through a
// `photo` object, and gets back only what the script returns, what it
// logged and what changed. The methods are every tool the server has,
// listed or not (`ToolContext.tools`), so this is how an agent that sees
// only the few listed tools reaches the rest; `help` describes them. Each call the script makes is an ordinary call
// of this caller (`ToolContext.call`): its scope, its check, its record,
// its proposal or commit, its toast. The script runs where the window
// says (`RunDeps.sandbox`: a worker without network in the browser); this
// provider only knows the calls going in and out.

import {
  type ClientInfo,
  cancellation,
  EDIT_META,
  type JsonObject,
  type JsonValue,
  jsonResult,
  type Provider,
  RUN_META,
  type Tool,
  type ToolContext,
  type ToolResult,
  textResult,
  tool,
} from '@photo/director-mcp';
import { z } from 'zod';

import { helpTool } from './help';
import { camel, scriptTools, sdkIndex } from './sdk';

/** What the window runs: the script and the calls it may make. */
export type SandboxJob = {
  /** The body of an async function; `photo` and `console` are given. */
  code: string;
  /** `photo.<method>` → the tool it calls. */
  methods: Record<string, string>;
  /** Stop the script after this long. */
  timeoutMs: number;
  /**
   * Makes one call for the script. Resolves with what the script gets back
   * and rejects with the reason it reads (an `Error`'s message).
   */
  call(tool: string, args: JsonValue): Promise<JsonValue>;
};

/** How a script ended. */
export type SandboxOutcome = {
  /** What it returned, as JSON (undefined when it returned nothing). */
  value?: JsonValue;
  /** What it logged, one string per `console.*` call. */
  logs: string[];
  /** The lines past what the sandbox keeps, only counted. */
  logsLeftOut?: number;
  /** Why it failed, when it threw or could not start. */
  error?: string;
  /** It ran past its time and was stopped. */
  timedOut?: boolean;
};

/** What a script says it does, for the person watching (never their photo). */
export type RunNarration = {
  runId: string;
  /** The caller's client: who is working. */
  by: ClientInfo;
  /** The person's request, in a few words. */
  asked: string | null;
  /** One short sentence for the person. */
  say: string | null;
  /** What this script does, a few words each. */
  steps: string[];
  /**
   * The person stops the script: the call under way is canceled and any
   * later one fails, so the script ends saying the person stopped it.
   */
  stop(): void;
};

/** Told as a script starts, changes something, and ends. */
export type RunNarrator = {
  start(narration: RunNarration): void;
  change(runId: string, change: { tool: string; did?: string }): void;
  end(runId: string, outcome: { error?: string }): void;
};

export type RunDeps = {
  /**
   * Runs a script somewhere it can reach nothing but `job.call`: no
   * network, no page, no storage. Resolves when it ends, however it ends.
   */
  sandbox(job: SandboxJob): Promise<SandboxOutcome>;
  /** The window showing the person what the agent does. */
  narrate?: RunNarrator;
};

const DEFAULT_SECONDS = 20;
const STOPPED = 'The person stopped this script.';
const MAX_SECONDS = 120;
const MAX_VALUE = 8000;
const MAX_LOG_LINES = 40;
const MAX_LOG_LINE = 400;
const MAX_CHANGES = 40;

/**
 * Ids as a script often passes them: the result of the call that made the
 * thing (`const c = await photo.newCanvas(…)`, then `photoId: c`) stands
 * for the id it holds.
 */
function withIds(args: JsonValue): JsonValue {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) {
    return args;
  }
  return Object.fromEntries(
    Object.entries(args).map(([key, value]): [string, JsonValue] => {
      const held =
        key.endsWith('Id') &&
        typeof value === 'object' &&
        value !== null &&
        !Array.isArray(value)
          ? value[key]
          : undefined;
      return [key, typeof held === 'string' ? held : value];
    }),
  );
}

/** Names a script uses for the same id: `remove` takes `id`, `set_values` `stepId`. */
const SAME_ID = [['id', 'stepId']] as const;

/**
 * An id under the name the tool does not take, when the one it takes is
 * missing: `photo.remove({ stepId })` is `photo.remove({ id })`.
 */
function withIdNames(found: Tool, args: JsonValue): JsonValue {
  const input = found.input;
  if (
    !(input instanceof z.ZodObject) ||
    typeof args !== 'object' ||
    args === null ||
    Array.isArray(args)
  ) {
    return args;
  }
  const takes = (key: string) => key in input.shape;
  const named: JsonObject = { ...args };
  for (const pair of SAME_ID) {
    for (const [want, given] of [pair, [...pair].reverse()]) {
      if (takes(want) && !takes(given) && !(want in named) && given in named) {
        named[want] = named[given];
        delete named[given];
      }
    }
  }
  return named;
}

/** What a call's result is to a script: its JSON, and what came besides. */
function scriptValue(result: ToolResult): JsonValue {
  if (result.structuredContent) return result.structuredContent;
  const texts: JsonValue[] = [];
  const attached: JsonObject[] = [];
  for (const part of result.content) {
    if (part.type === 'text') {
      try {
        texts.push(JSON.parse(part.text) as JsonValue);
      } catch {
        texts.push(part.text);
      }
    } else if (part.type === 'image') {
      // Pixels are no use to a script, and would fill its result.
      attached.push({ image: part.mimeType });
    } else {
      attached.push({
        file: part.resource.uri,
        mimeType: part.resource.mimeType,
      });
    }
  }
  const [only] = texts;
  if (
    texts.length === 1 &&
    typeof only === 'object' &&
    only !== null &&
    !Array.isArray(only)
  ) {
    return attached.length ? { ...only, attached } : only;
  }
  return {
    text: texts
      .map((each) => (typeof each === 'string' ? each : JSON.stringify(each)))
      .join('\n'),
    ...(attached.length ? { attached } : {}),
  };
}

const textOf = (result: ToolResult) =>
  result.content
    .map((part) => (part.type === 'text' ? part.text : ''))
    .join('\n');

/** At most `max` characters, saying how much was left out. */
const cut = (text: string, max: number) =>
  text.length > max
    ? `${text.slice(0, max)}… (${text.length - max} more characters)`
    : text;

let runs = 0;

/**
 * The `run` tool, and `help` that describes what a script can call: every
 * tool the server has but `run`, each a method of the script's `photo`
 * object, named in camelCase. `_providers` is not needed any more (the
 * methods come from the server); it is still taken from callers that pass it.
 */
export function createRunProvider(
  deps: RunDeps,
  _providers?: Provider[],
): Provider {
  const run = tool({
    name: 'run',
    title: 'Run a script',
    description:
      'Does anything the editor does, many steps in one call: an async JavaScript function body given `photo`, a method per editor action (help() lists them), e.g. await photo.addLayer({ toolId, values }). A failed call throws. Edits are proposed or applied (one Undo per photo) as this connection allows. No network. Returns its return value, console lines and what changed.',
    scope: 'read',
    readOnly: false,
    // What it tells the person watching may be left out (`say`, `steps`,
    // `asked`), so an old script call still runs, and is cut to fit rather
    // than refused; a strict port makes them required and nullable.
    strict: false,
    input: z
      .object({
        code: z
          .string()
          .min(1)
          .max(50_000)
          .nullable()
          .describe('The function body; null lists the methods.'),
        say: z.string().optional().describe('One sentence to the person.'),
        steps: z.array(z.string()).optional().describe('Short step names.'),
        asked: z.string().optional().describe('Their request, briefly.'),
        timeoutSeconds: z
          .number()
          .int()
          .min(1)
          .max(MAX_SECONDS)
          .nullable()
          .describe(
            `Seconds before it stops, 1 to ${MAX_SECONDS}; null for ${DEFAULT_SECONDS}.`,
          ),
      })
      .describe('A script.'),
    run: async (
      { code, timeoutSeconds, say, steps, asked },
      context: ToolContext,
    ) => {
      const tools = new Map(
        scriptTools(context.tools()).map((each): [string, Tool] => [
          each.name,
          each,
        ]),
      );
      if (code === null) return textResult(sdkIndex([...tools.values()]));
      const methods = Object.fromEntries(
        [...tools.keys()].map((name) => [camel(name), name]),
      );
      const runId = `run-${Date.now().toString(36)}-${++runs}`;
      const stop = cancellation();
      const changes: JsonObject[] = [];
      let calls = 0;
      let failed = 0;
      let stopped = false;
      const narrate = deps.narrate;
      narrate?.start({
        runId,
        by: context.caller.client,
        asked: asked ? asked.slice(0, 120) : null,
        say: say ? say.slice(0, 200) : null,
        steps: (steps ?? []).slice(0, 8).map((step) => step.slice(0, 60)),
        stop: () => {
          stopped = true;
          stop.cancel();
        },
      });
      const call = async (name: string, args: JsonValue) => {
        if (stopped) throw new Error(STOPPED);
        const found = tools.get(name);
        if (!found) {
          throw new Error(
            `There is no tool "${name}". help() lists the methods.`,
          );
        }
        calls += 1;
        const result = await context.call(
          name,
          withIdNames(found, withIds(args ?? {})),
          {
            meta: { [RUN_META]: runId },
            signal: stop.signal,
          },
        );
        if (result.isError) {
          failed += 1;
          throw new Error(stopped ? STOPPED : textOf(result));
        }
        const value = scriptValue(result);
        const data = result.structuredContent ?? {};
        if (!found.readOnly && data.changed !== false) {
          const edit = result._meta?.[EDIT_META] as
            | { photoId?: string; label?: string }
            | undefined;
          const photoId = edit?.photoId ?? data.photoId;
          narrate?.change(runId, {
            tool: name,
            ...(edit?.label ? { did: edit.label } : {}),
          });
          changes.push({
            tool: name,
            ...(typeof photoId === 'string' ? { photoId } : {}),
            ...(edit?.label
              ? { did: edit.label }
              : typeof data.did === 'string'
                ? { did: data.did }
                : {}),
            ...(typeof data.proposed === 'boolean'
              ? { proposed: data.proposed }
              : {}),
          });
        }
        return value;
      };
      const outcome = await (async () => {
        try {
          return await deps.sandbox({
            code,
            methods,
            timeoutMs: (timeoutSeconds ?? DEFAULT_SECONDS) * 1000,
            call,
          });
        } finally {
          // What the script left running stops with it.
          stop.cancel();
        }
      })();
      narrate?.end(
        runId,
        outcome.error === undefined ? {} : { error: outcome.error },
      );

      const logs = outcome.logs
        .slice(0, MAX_LOG_LINES)
        .map((line) => cut(line, MAX_LOG_LINE));
      const logged = outcome.logs.length + (outcome.logsLeftOut ?? 0);
      if (logged > MAX_LOG_LINES) {
        logs.push(`… ${logged - MAX_LOG_LINES} more lines`);
      }
      const value = outcome.value === undefined ? null : outcome.value;
      const json = JSON.stringify(value);
      const summary: JsonObject = {
        ...(outcome.error === undefined
          ? {
              value: json.length > MAX_VALUE ? cut(json, MAX_VALUE) : value,
            }
          : {
              error: outcome.timedOut
                ? `Stopped after ${timeoutSeconds ?? DEFAULT_SECONDS} s: ${outcome.error}`
                : outcome.error,
            }),
        calls,
        ...(failed ? { failed } : {}),
        changed: changes.slice(0, MAX_CHANGES),
        ...(changes.length > MAX_CHANGES
          ? { more: changes.length - MAX_CHANGES }
          : {}),
        ...(logs.length ? { logs } : {}),
      };
      const result = jsonResult(summary);
      return outcome.error === undefined
        ? result
        : { ...result, isError: true };
    },
  });
  return { name: 'run', tools: [run, helpTool] };
}
