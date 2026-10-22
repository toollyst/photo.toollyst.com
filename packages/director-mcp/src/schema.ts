// Tool input schemas: Zod in, JSON Schema out (docs/ai-and-platform.md
// §5). Zod stays the one source: the director validates every call
// against it, and lists it whole, with every constraint. What a model
// provider cannot take of a schema is for that provider's port to leave
// out; the director's check holds either way.
import { z } from 'zod';

import type { JsonObject, JsonValue } from './protocol';

type Node = { [key: string]: JsonValue };

const isNode = (value: JsonValue | undefined): value is Node =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A name for a shared definition, from what it says it is. */
function definitionName(node: Node, taken: Set<string>): string {
  const words =
    typeof node.description === 'string'
      ? (node.description.match(/[A-Za-z]+/g) ?? []).slice(0, 4)
      : [];
  const base =
    words
      .map((word) => `${word[0]?.toUpperCase()}${word.slice(1).toLowerCase()}`)
      .join('') || 'Shared';
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
  taken.add(name);
  return name;
}

/**
 * Writes every large part of a schema that appears more than once (a
 * placement box, a curve) once under `$defs` and refers to it,
 * so a big schema costs the model what it says, not how often it says it.
 * The largest repeat goes first, then what still repeats.
 */
function shareRepeats(schema: Node, minSize = 160): Node {
  let body = schema;
  const defs: Node = {};
  const taken = new Set<string>();

  /** Calls `visit` with every schema node under `node` (not `node`). */
  const each = (node: Node, visit: (child: Node) => void) => {
    for (const [key, value] of Object.entries(node)) {
      // Values are not schemas; the map of property names is not one
      // itself, but each property is.
      if (key === 'const' || key === 'enum' || key === 'default') continue;
      const children =
        key === 'properties' && isNode(value)
          ? Object.values(value)
          : Array.isArray(value)
            ? value
            : [value];
      for (const child of children) {
        if (!isNode(child)) continue;
        visit(child);
        each(child, visit);
      }
    }
  };
  const replace = (node: Node, text: string, ref: Node): Node =>
    Object.fromEntries(
      Object.entries(node).map(([key, value]) => {
        if (key === 'const' || key === 'enum' || key === 'default') {
          return [key, value];
        }
        const swap = (child: JsonValue): JsonValue =>
          !isNode(child)
            ? child
            : JSON.stringify(child) === text
              ? ref
              : replace(child, text, ref);
        if (key === 'properties' && isNode(value)) {
          return [
            key,
            Object.fromEntries(
              Object.entries(value).map(([name, child]) => [name, swap(child)]),
            ),
          ];
        }
        return [key, Array.isArray(value) ? value.map(swap) : swap(value)];
      }),
    );

  for (;;) {
    const counts = new Map<string, { node: Node; count: number }>();
    const count = (child: Node) => {
      const text = JSON.stringify(child);
      if (text.length < minSize) return;
      const seen = counts.get(text);
      if (seen) seen.count++;
      else counts.set(text, { node: child, count: 1 });
    };
    each(body, count);
    for (const definition of Object.values(defs)) {
      if (isNode(definition)) each(definition, count);
    }
    let largest: { text: string; node: Node } | null = null;
    for (const [text, { node, count: times }] of counts) {
      if (times > 1 && (!largest || text.length > largest.text.length)) {
        largest = { text, node };
      }
    }
    if (!largest) break;
    const name = definitionName(largest.node, taken);
    const ref = { $ref: `#/$defs/${name}` };
    body = replace(body, largest.text, ref);
    for (const [key, definition] of Object.entries(defs)) {
      if (isNode(definition))
        defs[key] = replace(definition, largest.text, ref);
    }
    defs[name] = largest.node;
  }
  return Object.keys(defs).length > 0 ? { ...body, $defs: defs } : body;
}

/**
 * A tool's input schema as plain JSON Schema: everything Zod says,
 * constraints included, with what repeats written once.
 */
export function plainJsonSchema(schema: z.ZodType): JsonObject {
  const { $schema: _dialect, ...json } = z.toJSONSchema(schema, {
    io: 'input',
    unrepresentable: 'throw',
  }) as Node;
  return shareRepeats(json);
}

/**
 * Fields of any JSON Schema that have no description, as paths; empty
 * when every field has one. The rule every tool keeps.
 */
export function undescribedFields(schema: JsonObject): string[] {
  const missing: string[] = [];
  const discriminators = new Set(['type', 'kind', 'component']);
  const seen = new Set<Node>();
  const defs = isNode(schema.$defs) ? schema.$defs : {};
  /** A node, or what it refers to. */
  const resolve = (node: Node): Node => {
    const name =
      typeof node.$ref === 'string'
        ? node.$ref.replace('#/$defs/', '')
        : undefined;
    const target = name === undefined ? undefined : defs[name];
    return isNode(target) ? { ...target, ...node, $ref: null } : node;
  };
  const walk = (given: Node, path: string) => {
    if (seen.has(given)) return;
    seen.add(given);
    const node = resolve(given);
    const properties = isNode(node.properties) ? node.properties : {};
    for (const [key, raw] of Object.entries(properties)) {
      if (!isNode(raw)) continue;
      const child = resolve(raw);
      const childPath = `${path}.${key}`;
      const options = [child.anyOf, child.oneOf].find(Array.isArray);
      const described =
        typeof child.description === 'string' ||
        (options?.every((option) => {
          const each = isNode(option) ? resolve(option) : null;
          return (
            each !== null &&
            (typeof each.description === 'string' || each.type === 'null')
          );
        }) ??
          false);
      if (!described && !discriminators.has(key)) missing.push(childPath);
      walk(child, childPath);
    }
    for (const key of [
      'anyOf',
      'oneOf',
      'allOf',
      'items',
      'prefixItems',
      'additionalProperties',
    ]) {
      const value = node[key];
      const children = Array.isArray(value) ? value : value ? [value] : [];
      for (const child of children) if (isNode(child)) walk(child, path);
    }
  };
  walk(schema as Node, '');
  return [...new Set(missing)];
}

/** What a wrapper (optional, nullable, default, pipe) holds, or null. */
function innerOf(schema: z.ZodType): z.ZodType | null {
  if (
    schema instanceof z.ZodOptional ||
    schema instanceof z.ZodNullable ||
    schema instanceof z.ZodDefault ||
    schema instanceof z.ZodReadonly
  ) {
    return schema.unwrap() as z.ZodType;
  }
  if (schema instanceof z.ZodPipe) return schema.in as z.ZodType;
  if (schema instanceof z.ZodLazy) return schema.unwrap() as z.ZodType;
  return null;
}

/**
 * A value with every field that takes null and was left out set to null,
 * at any depth (a stroke's `from`). A listed schema says such a field must
 * be given, for providers that want every field; a field that takes null
 * may be left out all the same, as the lookups say (`from?`).
 */
export function withNulls(schema: z.ZodType, value: unknown): unknown {
  const inner = innerOf(schema);
  if (inner) return value === null ? value : withNulls(inner, value);
  if (schema instanceof z.ZodArray && Array.isArray(value)) {
    return value.map((each) => withNulls(schema.element as z.ZodType, each));
  }
  if (
    schema instanceof z.ZodObject &&
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  ) {
    const given = value as Record<string, unknown>;
    const filled: Record<string, unknown> = { ...given };
    for (const [key, field] of Object.entries(schema.shape)) {
      const each = field as z.ZodType;
      if (key in given) filled[key] = withNulls(each, given[key]);
      else if (each.safeParse(null).success) filled[key] = null;
    }
    return filled;
  }
  if (schema instanceof z.ZodUnion && value !== null) {
    // The first object it could be fills it; the union then checks it.
    for (const option of schema.options as z.ZodType[]) {
      const filled = withNulls(option, value);
      if (option.safeParse(filled).success) return filled;
    }
  }
  return value;
}
