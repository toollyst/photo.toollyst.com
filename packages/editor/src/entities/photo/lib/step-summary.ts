import {
  type AnyTool,
  fieldSpec,
  type ToolRequest,
  type Translate,
  valuesOf,
} from '@photo/engine';

/**
 * A step's one-line summary. Photos it reads that are closed now are left
 * out: they are no longer drawn, so a PDF's pages don't count them.
 */
export function stepSummary(
  tool: AnyTool,
  step: ToolRequest,
  isOpen: (photoId: string) => boolean,
  t: Translate,
): string {
  const values = { ...valuesOf(tool, step) };
  for (const key of Object.keys(tool.fields)) {
    const value = values[key];
    if (Array.isArray(value) && fieldSpec(tool, key).type === 'photos') {
      values[key] = value.filter((id) => typeof id === 'string' && isOpen(id));
    }
  }
  return tool.summarize(values, t);
}
