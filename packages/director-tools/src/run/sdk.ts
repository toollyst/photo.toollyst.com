// The script's `photo` object as a model reads it (docs/desktop-strategy.md
// §1, item 2): every tool the server has is a method, named in camelCase,
// and its arguments are printed from the tool's own schema, short and
// exact. Nothing here names a tool: a tool added to any provider is a
// method, with its signature, the moment the server has it.

import {
  type JsonObject,
  type JsonValue,
  plainJsonSchema,
  type Tool,
  toolInputSchema,
} from '@photo/director-mcp';
import type { z } from 'zod';

/** `add_layer` → `addLayer`. */
export const camel = (name: string) =>
  name.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());

/** The tools a script calls: every one but the script itself. */
export const scriptTools = (tools: readonly Tool[]) =>
  tools.filter((each) => each.name !== 'run');

type Node = JsonObject;

const isNode = (value: JsonValue | undefined): value is Node =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A schema node, or what its `$ref` points at. */
const resolve = (node: Node, defs: Node): Node => {
  const ref = node.$ref;
  if (typeof ref !== 'string') return node;
  const found = defs[ref.replace('#/$defs/', '')];
  return isNode(found) ? resolve(found, defs) : node;
};

const isNull = (node: JsonValue) => isNode(node) && node.type === 'null';

/** Whether a node takes null (null means "leave it" or "none"). */
const takesNull = (node: Node, defs: Node) => {
  const own = resolve(node, defs);
  if (Array.isArray(own.type)) return own.type.includes('null');
  const options = own.anyOf ?? own.oneOf;
  return Array.isArray(options) && options.some(isNull);
};

/** The node without its null option. */
const withoutNull = (node: Node, defs: Node): Node => {
  const own = resolve(node, defs);
  if (Array.isArray(own.type)) {
    const rest = own.type.filter((type) => type !== 'null');
    return { ...own, type: rest.length === 1 ? (rest[0] ?? null) : rest };
  }
  const options = own.anyOf ?? own.oneOf;
  if (!Array.isArray(options)) return own;
  const rest = options.filter((option) => !isNull(option)).filter(isNode);
  return rest.length === 1 && rest[0]
    ? { description: own.description ?? null, ...resolve(rest[0], defs) }
    : { ...own, anyOf: rest };
};

/**
 * A bound as few characters as it takes: a tiny one (a pixel of the largest
 * canvas, 1/16384) in two digits, rounded into the range.
 */
const bound = (n: Node['minimum'], up: boolean) => {
  if (n === undefined) return '';
  if (typeof n !== 'number' || n === 0 || Math.abs(n) >= 0.001) return `${n}`;
  const unit = 10 ** (Math.floor(Math.log10(Math.abs(n))) - 1);
  return (Math[up ? 'ceil' : 'floor'](n / unit) * unit).toExponential(1);
};

const range = (node: Node) => {
  if (node.exclusiveMinimum !== undefined && node.maximum === undefined) {
    return ` >${node.exclusiveMinimum}`;
  }
  const min = node.minimum ?? node.exclusiveMinimum;
  const max = node.maximum ?? node.exclusiveMaximum;
  if (min === undefined && max === undefined) return '';
  return ` ${bound(min, true)}..${bound(max, false)}`;
};

/** An object inside another whose type is longer than this is shown as `{ … }`: its description says it. */
const NESTED_LONG = 160;

const inner = (text: string) =>
  text.length > NESTED_LONG && text.startsWith('{')
    ? `{ … }${text.endsWith('[]') ? '[]' : ''}${text.endsWith(' | null') ? ' | null' : ''}`
    : text;

/** A list of choices longer than this shows its first `SHOWN`, and where the rest are. */
const LONG_LIST = 16;
const SHOWN = 8;

/**
 * A schema node as a short type: `number 0..100`, `"a"|"b"`, `{ x, y }[]`;
 * `more`, where a long list of choices is said in full.
 */
function typeText(given: Node, defs: Node, more?: string): string {
  const node = resolve(given, defs);
  const options = node.anyOf ?? node.oneOf;
  if (Array.isArray(options)) {
    return options
      .filter(isNode)
      .map((option) => typeText(option, defs, more))
      .join(' | ');
  }
  if (Array.isArray(node.type)) {
    return node.type
      .map((type) => typeText({ ...node, type }, defs))
      .join(' | ');
  }
  if ('const' in node) return JSON.stringify(node.const);
  if (Array.isArray(node.enum)) {
    // A select says its values, with what each is called, in its description.
    return typeof node.description === 'string' &&
      node.description.includes('One of:')
      ? 'enum'
      : more && node.enum.length > LONG_LIST
        ? `${node.enum
            .slice(0, SHOWN)
            .map((value) => JSON.stringify(value))
            .join('|')}|… ${node.enum.length - SHOWN} more: help("${more}")`
        : node.enum.map((value) => JSON.stringify(value)).join('|');
  }
  switch (node.type) {
    case 'string':
      return typeof node.pattern === 'string' && node.pattern.includes('a-f')
        ? '"#rrggbb"'
        : 'string';
    case 'number':
    case 'integer':
      return `${node.type === 'integer' ? 'integer' : 'number'}${range(node)}`;
    case 'boolean':
      return 'boolean';
    case 'null':
      return 'null';
    case 'array': {
      const items = isNode(node.items) ? typeText(node.items, defs) : 'any';
      const fixed =
        node.minItems !== undefined && node.minItems === node.maxItems
          ? ` (${node.minItems})`
          : '';
      return `${items.includes(' ') && !items.startsWith('{') ? `(${items})` : items}[]${fixed}`;
    }
    case 'object': {
      const properties = isNode(node.properties) ? node.properties : null;
      if (!properties) return '{ [key]: any }';
      const required = new Set(
        Array.isArray(node.required) ? (node.required as string[]) : [],
      );
      const fields = Object.entries(properties)
        .filter(([, child]) => isNode(child))
        .map(([key, child]) => {
          const optional = !required.has(key);
          return `${key}${optional ? '?' : ''}: ${inner(typeText(child as Node, defs))}`;
        });
      return `{ ${fields.join(', ')} }`;
    }
    default:
      return 'any';
  }
}

/** The descriptions of an object's fields, one level down, for a field's lines. */
function innerLines(node: Node, defs: Node, indent: string): string[] {
  const own = withoutNull(node, defs);
  const object =
    own.type === 'array' && isNode(own.items) ? resolve(own.items, defs) : own;
  const properties = isNode(object.properties) ? object.properties : null;
  if (!properties) return [];
  return Object.entries(properties).flatMap(([key, child]) =>
    isNode(child) && typeof resolve(child, defs).description === 'string'
      ? [`${indent}.${key}: ${resolve(child, defs).description}`]
      : [],
  );
}

/**
 * A description's "One of: …" with a long list of choices: its first
 * `SHOWN`, and where the rest are.
 */
function shortChoices(description: string, more: string): string {
  const found = /One of: (.*?)\.( Another [a-z]+ is taken too\.)?$/.exec(
    description,
  );
  if (!found) return description;
  const choices = found[1].split(/, (?=["\d-])/);
  if (choices.length <= LONG_LIST) return description;
  return `${description.slice(0, found.index)}One of ${choices.length}: ${choices
    .slice(0, SHOWN)
    .join(', ')}, … help("${more}").${found[2] ?? ''}`;
}

/**
 * An object schema's fields, a line each: `name?: type = default — what it
 * is`. A field that takes null may be left out (`?`); `defaults` adds what
 * a field starts as.
 */
function fieldLines(
  schema: Node,
  defaults: Record<string, unknown> = {},
  indent = '  ',
  keep: (key: string) => boolean = () => true,
  more?: (key: string) => string,
): string[] {
  const defs = isNode(schema.$defs) ? schema.$defs : {};
  const own = resolve(schema, defs);
  const properties = isNode(own.properties) ? own.properties : {};
  const required = new Set(
    Array.isArray(own.required) ? (own.required as string[]) : [],
  );
  return Object.entries(properties).flatMap(([key, child]) => {
    if (!isNode(child) || !keep(key)) return [];
    const optional = !required.has(key) || takesNull(child, defs);
    const shown = optional ? withoutNull(child, defs) : resolve(child, defs);
    const start =
      key in defaults ? ` = ${JSON.stringify(defaults[key] ?? null)}` : '';
    const said = typeof shown.description === 'string' ? shown.description : '';
    const description = said
      ? ` — ${more ? shortChoices(said, more(key)) : said}`
      : '';
    return [
      `${indent}${key}${optional ? '?' : ''}: ${typeText(shown, defs, more?.(key))}${start}${description}`,
      ...innerLines(child, defs, `${indent}  `),
    ];
  });
}

/** A tool's input schema, whole. */
const inputOf = (tool: Tool): Node => toolInputSchema(tool);

/** The names of a tool's arguments, `?` on those that may be left out. */
function argumentNames(tool: Tool): string[] {
  const schema = inputOf(tool);
  const defs = isNode(schema.$defs) ? schema.$defs : {};
  const properties = isNode(schema.properties) ? schema.properties : {};
  const required = new Set(
    Array.isArray(schema.required) ? (schema.required as string[]) : [],
  );
  return Object.entries(properties).map(([key, child]) =>
    !required.has(key) || (isNode(child) && takesNull(child, defs))
      ? `${key}?`
      : key,
  );
}

/**
 * `addLayer({ photoId?, toolId, values?, layerId? })`; `short`, the index's
 * `addLayer*({ toolId, values?, layerId? })`: `*` for a photo it may be given.
 */
function signature(tool: Tool, short = false): string {
  const all = argumentNames(tool);
  const names = short ? all.filter((name) => name !== 'photoId?') : all;
  const mark = names.length < all.length ? '*' : '';
  // Short: what must be given and the first few that may; help has the rest.
  let optional = 0;
  const shown = short
    ? names.filter(
        (name) => !name.endsWith('?') || ++optional <= SHORT_OPTIONAL,
      )
    : names;
  const shortened = shown.length < names.length ? [...shown, '…'] : shown;
  return `${camel(tool.name)}${mark}(${shortened.length ? `{ ${shortened.join(', ')} }` : ''})`;
}

/** How many optional arguments a method's line in the index names. */
const SHORT_OPTIONAL = 3;

/** What only some connections may call, said on the method. */
const NEEDS: Record<string, string> = {
  write: ' [Change directly only]',
};

/** One tool as a method, in full: what it does and every argument. */
export function methodHelp(tool: Tool): string {
  return [
    `photo.${signature(tool)}${NEEDS[tool.scope] ?? ''} — the ${tool.name} tool.`,
    tool.description,
    ...fieldLines(inputOf(tool)),
  ].join('\n');
}

/**
 * Every method of `photo`, a line each, and how to learn more. What `run`
 * with no code and `help` with no topic give.
 */
export function sdkIndex(tools: readonly Tool[]): string {
  return [
    'In run, `photo` has a method per tool below: one object in (? optional, … more), its JSON result out, errors thrown. photo.call(name, args) calls a tool by its snake_case name; * also takes photoId? (default: the photo being edited). Pictures and files come only from render_photo, export and capture_window called as tools.',
    'help("<method>") gives its exact arguments; help("elements" | "layers") what can be added; help("layer:<kind>") the fields add_layer and set_values take, with defaults; help("<words>") searches all of it.',
    ...scriptTools(tools).map(
      (each) =>
        `  ${signature(each, true)}${NEEDS[each.scope] ?? ''}${titled(each)}`,
    ),
  ].join('\n');
}

/** A tool's title after its name, when it says more than the name does. */
const titled = (tool: Tool) =>
  tool.title.toLowerCase().replace(/[^a-z]/g, '') ===
  tool.name.replace(/_/g, '')
    ? ''
    : ` — ${tool.title}`;

/**
 * A Zod schema's fields as lines (an element's form); `more`, the help
 * topic that says a field's long list of choices in full.
 */
export const formLines = (
  schema: z.ZodType,
  defaults: Record<string, unknown>,
  keep?: (key: string) => boolean,
  more?: (key: string) => string,
) => fieldLines(plainJsonSchema(schema), defaults, '  ', keep, more);
