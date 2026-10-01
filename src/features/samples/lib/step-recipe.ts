import {
  type AnyTool,
  CURVE_CHANNELS,
  type Curve,
  fieldSpec,
  isBound,
  isLinearCurve,
  propAt,
} from '@photo/engine';

/** One setting as people read it: `+60`, `JPEG`, `on`. */
function formatValue(tool: AnyTool, key: string, value: unknown): string {
  const spec = fieldSpec(tool, key);
  switch (spec.type) {
    case 'number': {
      const number = Number(value);
      const sign = spec.min !== undefined && spec.min < 0 && number > 0;
      return `${sign ? '+' : ''}${number}${spec.unit ?? ''}`;
    }
    case 'select':
      return String(
        spec.options.find((option) => option.value === value)?.label ?? value,
      );
    case 'boolean':
      return value ? 'on' : 'off';
    default:
      return String(value);
  }
}

/**
 * The settings a preset step sets, in full, e.g. `Blue hue −100, Contrast +10`.
 * Bound fields use their prop's own label, which says more than a short
 * field label ("Blue hue" rather than "Blue"). Empty when it keeps defaults.
 */
export function stepRecipe(
  tool: AnyTool,
  values: Record<string, unknown> = {},
): string {
  return Object.entries(values)
    .flatMap(([key, value]) => {
      const field = tool.fields[key];
      if (!field) return [];
      const spec = fieldSpec(tool, key);
      if (spec.type === 'curve') {
        // Which channels it bends; the points themselves don't read as words.
        const bent = CURVE_CHANNELS.filter(
          (channel) =>
            !isLinearCurve((value as Curve | undefined)?.[channel] ?? []),
        ).map((channel) => (channel === 'rgb' ? 'RGB' : channel));
        return bent.length ? [`${spec.label} on ${bent.join(', ')}`] : [];
      }
      if (spec.type === 'lut') {
        const { name } = value as { name?: string };
        return name ? [`${spec.label} “${name}”`] : [];
      }
      if (
        ['rect', 'transform', 'line', 'strokes', 'photos'].includes(spec.type)
      )
        return [];
      const label = isBound(field)
        ? propAt(tool, field.bind).label
        : spec.label;
      return `${label} ${formatValue(tool, key, value)}`;
    })
    .join(', ');
}
