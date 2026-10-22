// An element's values and its layer's props as an agent gives them,
// checked against the engine layer's spec before anything is worked out:
// what does not fit is said, field by field.

import { withNulls } from '@photo/director-mcp';
import { type AnyTool, type FormValues, propAt } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { z } from 'zod';

import { propInput, toolFields } from '../schema';

export const Values = z
  .record(z.string(), z.unknown())
  .nullable()
  .describe(
    'Fields to set, by key, shaped as help("layer:<kind>") describes them. Fields left out keep their value; null for none.',
  );

/** An element (`layer:<kind>`) by id; throws when there is none. */
export function toolOf(toolId: string): AnyTool {
  const found = getTool(toolId);
  if (!found) {
    throw new Error(
      `There is no element "${toolId}". help("elements") lists them.`,
    );
  }
  return found;
}

/** Checks values against an element's fields; throws saying what does not fit. */
export function checked(tool: AnyTool, values: FormValues | null): FormValues {
  if (!values) return {};
  const fields = toolFields(tool);
  const out: FormValues = {};
  const problems: string[] = [];
  for (const [key, value] of Object.entries(values)) {
    const field = fields[key];
    if (!field) {
      problems.push(
        key in tool.fields
          ? `- ${key}: this field is set by hand in the editor, not here.`
          : `- ${key}: ${tool.name} has no such field. Its fields: ${Object.keys(fields).join(', ') || 'none'}.`,
      );
      continue;
    }
    if (value === null) continue;
    const parsed = field.safeParse(withNulls(field, value));
    if (parsed.success) out[key] = parsed.data;
    else {
      for (const issue of parsed.error.issues) {
        problems.push(`- ${[key, ...issue.path].join('.')}: ${issue.message}`);
      }
    }
  }
  if (problems.length) {
    throw new Error(
      `The values do not fit ${tool.name} (help("${tool.id}") shows its fields):\n${problems.join('\n')}`,
    );
  }
  return out;
}

/**
 * Checks props given by path (`<layer>.<prop>`) against the step's layers;
 * throws saying what does not fit.
 */
export function checkedProps(
  tool: AnyTool,
  props: Record<string, unknown>,
): [string, unknown][] {
  const out: [string, unknown][] = [];
  const problems: string[] = [];
  const layers = tool.layers.map((layer) => `${layer.id} (${layer.kind})`);
  for (const [path, value] of Object.entries(props)) {
    let input: ReturnType<typeof propInput>;
    try {
      input = propInput(propAt(tool, path));
    } catch {
      problems.push(
        `- ${path}: not a prop of ${tool.name}'s layers: ${layers.join(', ')}. help("layer:<kind>") lists a kind's props.`,
      );
      continue;
    }
    if (!input) {
      problems.push(`- ${path}: this prop is set by the editor, not here.`);
      continue;
    }
    const parsed = input.safeParse(withNulls(input, value));
    if (parsed.success) out.push([path, parsed.data]);
    else {
      for (const issue of parsed.error.issues) {
        problems.push(`- ${[path, ...issue.path].join('.')}: ${issue.message}`);
      }
    }
  }
  if (problems.length) {
    throw new Error(
      `The props do not fit ${tool.name}:\n${problems.join('\n')}`,
    );
  }
  return out;
}
