import { msg, type Translate } from '@photo/editor';
import {
  type AnyTool,
  type Artboard,
  type ColorStop,
  CURVE_CHANNELS,
  type Curve,
  fieldSpec,
  isBound,
  isLinearCurve,
  propAt,
} from '@photo/engine';

/** A curve's channels, as words. */
const CHANNEL_NAMES = {
  rgb: 'RGB',
  red: msg('red'),
  green: msg('green'),
  blue: msg('blue'),
} as const;

/** One setting as people read it: `+60`, `JPEG`, `on`. */
function formatValue(
  tool: AnyTool,
  key: string,
  value: unknown,
  t: Translate,
): string {
  const spec = fieldSpec(tool, key);
  switch (spec.type) {
    case 'number': {
      const number = Number(value);
      const sign = spec.min !== undefined && spec.min < 0 && number > 0;
      return `${sign ? '+' : ''}${number}${spec.unit ?? ''}`;
    }
    case 'select':
      return t(
        String(
          spec.options.find((option) => option.value === value)?.label ?? value,
        ),
      );
    case 'boolean':
      return value ? t('on') : t('off');
    case 'stops':
      // A gradient's colors between its ends, each where it sits.
      return (value as ColorStop[])
        .map(
          (stop) =>
            `${stop.color === 'transparent' ? t('None') : stop.color} ${stop.at}%`,
        )
        .join(' · ');
    case 'artboards':
      // Each page by its name and size.
      return (value as Artboard[])
        .map((board) => `${board.name} ${board.width}×${board.height}`)
        .join(' · ');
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
  values: Record<string, unknown> | undefined,
  t: Translate,
): string {
  return Object.entries(values ?? {})
    .flatMap(([key, value]) => {
      const field = tool.fields[key];
      if (!field) return [];
      const spec = fieldSpec(tool, key);
      if (spec.type === 'curve') {
        // Which channels it bends; the points themselves don't read as words.
        const bent = CURVE_CHANNELS.filter(
          (channel) =>
            !isLinearCurve((value as Curve | undefined)?.[channel] ?? []),
        ).map((channel) => t(CHANNEL_NAMES[channel]));
        return bent.length
          ? [
              t('{label} on {channels}', {
                label: t(spec.label),
                channels: bent.join(', '),
              }),
            ]
          : [];
      }
      if (spec.type === 'stops' && !(value as ColorStop[] | undefined)?.length)
        return [];
      if (spec.type === 'lut') {
        const { name } = value as { name?: string };
        return name ? [`${t(spec.label)} “${name}”`] : [];
      }
      if (
        ['rect', 'transform', 'line', 'strokes', 'photos', 'asset'].includes(
          spec.type,
        )
      )
        return [];
      const label = isBound(field)
        ? propAt(tool, field.bind).label
        : spec.label;
      return `${t(label)} ${formatValue(tool, key, value, t)}`;
    })
    .join(', ');
}
