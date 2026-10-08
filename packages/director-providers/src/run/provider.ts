// One script instead of many calls (docs/desktop-strategy.md §1, C0): an
// agent sends a short JavaScript body that calls the other tools through a
// `photo` object, and gets back only what the script returns, what it
// logged and what changed. Each call the script makes is an ordinary call
// of this caller (`ToolContext.call`): its scope, its check, its record,
// its proposal or commit, its toast. The script runs where the window
// says (`RunDeps.sandbox`: a worker without network in the browser); this
// provider only knows the calls going in and out.

import {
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
} from '@photo/director';
import { z } from 'zod';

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
  /** Why it failed, when it threw or could not start. */
  error?: string;
  /** It ran past its time and was stopped. */
  timedOut?: boolean;
};

export type RunDeps = {
  /**
   * Runs a script somewhere it can reach nothing but `job.call`: no
   * network, no page, no storage. Resolves when it ends, however it ends.
   */
  sandbox(job: SandboxJob): Promise<SandboxOutcome>;
};

const DEFAULT_SECONDS = 20;
const MAX_SECONDS = 120;
const MAX_VALUE = 8000;
const MAX_LOG_LINES = 40;
const MAX_LOG_LINE = 400;
const MAX_CHANGES = 40;

/** `add_layer` → `addLayer`. */
const camel = (name: string) =>
  name.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());

/** A tool's input with the fields that may be null and were left out set to null. */
function withNulls(found: Tool, args: JsonValue): JsonValue {
  const input = found.input;
  if (
    !(input instanceof z.ZodObject) ||
    typeof args !== 'object' ||
    args === null ||
    Array.isArray(args)
  ) {
    return args;
  }
  const filled: JsonObject = { ...args };
  for (const [key, field] of Object.entries(input.shape)) {
    if (key in filled) continue;
    if ((field as z.ZodType).safeParse(null).success) filled[key] = null;
  }
  return filled;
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
 * The `run` tool, over the tools of `providers`: each becomes a method of
 * the script's `photo` object, named in camelCase.
 */
export function createRunProvider(
  deps: RunDeps,
  providers: Provider[],
): Provider {
  const tools = new Map(
    providers.flatMap((provider) =>
      provider.tools.map((each): [string, Tool] => [each.name, each]),
    ),
  );
  const methods = Object.fromEntries(
    [...tools.keys()].map((name) => [camel(name), name]),
  );
  const declaration = [
    '// The script is the body of an async function; `return` a JSON value.',
    '// Each method calls the tool of that name (snake_case) with the same',
    '// arguments; fields that take null may be left out. It resolves with',
    "// the tool's JSON result (images and files only by type) and throws",
    "// Error(the tool's message) when the call fails or is not allowed.",
    'declare const photo: {',
    ...[...tools.values()].map((each) => {
      const shape =
        each.input instanceof z.ZodObject
          ? Object.entries(each.input.shape).map(
              ([key, field]) =>
                `${key}${(field as z.ZodType).safeParse(null).success ? '?' : ''}`,
            )
          : [];
      const optional = shape.every((key) => key.endsWith('?'));
      return `  ${camel(each.name)}(${shape.length ? `a${optional ? '?' : ''}: { ${shape.join(', ')} }` : ''}): Promise<any>;`;
    }),
    '  call(tool: string, args?: object): Promise<any>;',
    '};',
    'declare const console: { log(...a: any[]): void }; // returned as logs',
  ].join('\n');

  const run = tool({
    name: 'run',
    title: 'Run a script',
    description:
      'Runs a short JavaScript script that calls the other tools, so many steps take one call. The script is an async function body given `photo`: each tool is a method in camelCase with the same arguments (fields that take null may be left out), e.g. await photo.addLayer({ toolId: "layer:text", values: {…} }); photo.call(name, args) also works. A failed call throws. Each call is checked and taken as a call of its own: proposed, or applied (one Undo per photo), as this connection allows. No network or page: only `photo` and `console`. Returns the script\'s return value (JSON), its console lines and what changed. code null returns the typed method list.',
    scope: 'read',
    readOnly: false,
    input: z
      .object({
        code: z
          .string()
          .min(1)
          .max(50_000)
          .nullable()
          .describe(
            'JavaScript: the body of an async function using `photo`, e.g. "const p = await photo.listPhotos(); return p.editing;". null returns the methods.',
          ),
        timeoutSeconds: z
          .number()
          .int()
          .min(1)
          .max(MAX_SECONDS)
          .nullable()
          .describe(
            `Stop the script after this many seconds, 1 to ${MAX_SECONDS}; null for ${DEFAULT_SECONDS}.`,
          ),
      })
      .describe('The script, and how long it may take.'),
    run: async ({ code, timeoutSeconds }, context: ToolContext) => {
      if (code === null) return textResult(declaration);
      const runId = `run-${Date.now().toString(36)}-${++runs}`;
      const stop = cancellation();
      const changes: JsonObject[] = [];
      let calls = 0;
      let failed = 0;
      const call = async (name: string, args: JsonValue) => {
        const found = tools.get(name);
        if (!found) {
          throw new Error(
            `There is no tool "${name}". Send code null to list the methods.`,
          );
        }
        calls += 1;
        const result = await context.call(name, withNulls(found, args ?? {}), {
          meta: { [RUN_META]: runId },
          signal: stop.signal,
        });
        if (result.isError) {
          failed += 1;
          throw new Error(textOf(result));
        }
        const value = scriptValue(result);
        const data = result.structuredContent ?? {};
        if (!found.readOnly && data.changed !== false) {
          const edit = result._meta?.[EDIT_META] as
            | { photoId?: string; label?: string }
            | undefined;
          const photoId = edit?.photoId ?? data.photoId;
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

      const logs = outcome.logs
        .slice(0, MAX_LOG_LINES)
        .map((line) => cut(line, MAX_LOG_LINE));
      if (outcome.logs.length > MAX_LOG_LINES) {
        logs.push(`… ${outcome.logs.length - MAX_LOG_LINES} more lines`);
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
  return { name: 'run', tools: [run] };
}
