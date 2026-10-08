// Tools and resources: what a provider offers through the director
// (docs/ai-and-platform.md §5). A provider is one ability (the
// document, rendering, later assets) and binds its tools to
// what it needs; the director only checks, runs and records them.
import type { z } from 'zod';

import type { Caller, Scope } from './caller';
import type {
  JsonObject,
  JsonValue,
  ResourceContents,
  ToolResult,
} from './protocol';
import { plainJsonSchema } from './schema';
import type { Signal } from './signal';

/** What a running tool knows about its call. */
export type ToolContext = {
  caller: Caller;
  /** Fires when the call is canceled. */
  signal: Signal;
  /** Reports progress to the caller (`notifications/progress`). */
  progress(done: number, total?: number, message?: string): void;
  /**
   * The request's `_meta` from the client, e.g. the conversation and turn
   * an assistant's call belongs to.
   */
  meta: JsonObject;
  /**
   * Calls another tool as the same caller, the way a request does: its
   * scope is checked, its input too, and the call is recorded. A refused or
   * failed call resolves with `isError`; a canceled one rejects with
   * `CanceledError`. `meta` is added to this call's `_meta`; `signal`
   * cancels it besides this call's own.
   */
  call(
    name: string,
    input: JsonValue,
    options?: { meta?: JsonObject; signal?: Signal },
  ): Promise<ToolResult>;
  /**
   * Every tool the server has, listed or not, in provider order: what
   * `call` can reach. A tool that offers the others (a script, a lookup)
   * reads them here, so a tool added to any provider joins it.
   */
  tools(): readonly Tool[];
};

export type Tool<Input = unknown> = {
  /** snake_case, unique across providers. */
  name: string;
  /** For people: shown on the tool's card. */
  title: string;
  /** For the model: what it does, when to use it, what it returns. */
  description: string;
  /** What the caller must be allowed to do. */
  scope: Scope;
  input: z.ZodType<Input>;
  /** Changes nothing: reading, rendering to look. */
  readOnly: boolean;
  /** May remove or overwrite something the person made. */
  destructive: boolean;
  /** Reaches outside this editor (a model, a service). */
  openWorld: boolean;
  /**
   * Whether a model provider that holds a model to a tool's schema can be
   * given this one: nothing optional (nullable instead), no maps, nothing
   * recursive. False for the few whose schema cannot be (a tool's form
   * values, by field). Listed as `photo/strict`; the director's own check
   * of every call holds either way.
   */
  strict: boolean;
  run(input: Input, context: ToolContext): Promise<ToolResult>;
};

/** Makes a tool, typing `run`'s input from the schema. */
export function tool<S extends z.ZodType>(
  definition: Omit<
    Tool<z.output<S>>,
    'input' | 'destructive' | 'openWorld' | 'strict'
  > & {
    input: S;
    destructive?: boolean;
    openWorld?: boolean;
    strict?: boolean;
  },
): Tool {
  return {
    destructive: false,
    openWorld: false,
    strict: true,
    ...definition,
  } as Tool;
}

const schemas = new WeakMap<Tool, JsonObject>();

/**
 * A tool's input schema for `tools/list`: plain JSON Schema, whole.
 * Worked out once per tool.
 */
export function toolInputSchema(tool: Tool): JsonObject {
  let schema = schemas.get(tool);
  if (!schema) {
    schema = plainJsonSchema(tool.input);
    schemas.set(tool, schema);
  }
  return schema;
}

/** A resource at a fixed URI. */
export type Resource = {
  uri: string;
  name: string;
  title: string;
  description: string;
  mimeType: string;
  scope: Scope;
  read(context: ToolContext): Promise<string>;
};

/**
 * Resources whose URIs follow a template, e.g. `photo://tools/{id}`:
 * each `{name}` matches one path segment.
 */
export type ResourceTemplate = {
  uriTemplate: string;
  name: string;
  title: string;
  description: string;
  mimeType: string;
  scope: Scope;
  read(params: Record<string, string>, context: ToolContext): Promise<string>;
};

export type Provider = {
  /** One ability: `document`, `render` … */
  name: string;
  tools: Tool[];
  resources?: Resource[];
  resourceTemplates?: ResourceTemplate[];
};

/** The values of a template's `{names}` in `uri`, or null if it does not match. */
export function matchTemplate(
  template: string,
  uri: string,
): Record<string, string> | null {
  const names: string[] = [];
  const pattern = template
    .split(/(\{[^}]+\})/)
    .map((part) => {
      const name = /^\{([^}]+)\}$/.exec(part)?.[1];
      if (name) {
        names.push(name);
        return '([^/]+)';
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  const match = new RegExp(`^${pattern}$`).exec(uri);
  if (!match) return null;
  return Object.fromEntries(
    names.map((name, i) => [name, decodeURIComponent(match[i + 1] ?? '')]),
  );
}

/** A text result: what the model reads. */
export function textResult(
  text: string,
  extra: { structuredContent?: JsonObject; _meta?: JsonObject } = {},
): ToolResult {
  return { content: [{ type: 'text', text }], ...extra };
}

/** A JSON result: the value as text for the model, and as data. */
export function jsonResult(
  value: JsonObject,
  extra: { _meta?: JsonObject } = {},
): ToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(value) }],
    structuredContent: value,
    ...extra,
  };
}

/** A failed call's result: why, for the model to fix its request. */
export function errorResult(message: string, _meta?: JsonObject): ToolResult {
  return {
    content: [{ type: 'text', text: message }],
    isError: true,
    ...(_meta ? { _meta } : {}),
  };
}

/** Text of a resource, for `resources/read`. */
export const resourceContents = (
  uri: string,
  mimeType: string,
  text: string,
): ResourceContents => ({ uri, mimeType, text });

export type { JsonValue };
