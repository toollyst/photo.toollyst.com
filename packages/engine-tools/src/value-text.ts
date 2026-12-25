import type { PropSpec, Translate } from '@photo/engine';

/*
 * A layer's values in a few letters: what a line of the history says was
 * changed. Only what reads at a glance; a curve, strokes or a place are
 * known by their name alone.
 */

/** A number as people write it: no more than two decimals, and a real minus. */
const numberText = (value: number) =>
  String(Math.round(value * 100) / 100 || 0).replace('-', '−');

/** Units that stand against the number; any other keeps its distance. */
const TIGHT: ReadonlySet<string> = new Set(['%', '°', '×']);

const unitText = (unit = '') => (!unit || TIGHT.has(unit) ? unit : ` ${unit}`);

/** A value in words; null for one that is seen, not read. */
export function valueText(
  spec: PropSpec,
  value: unknown,
  t: Translate,
): string | null {
  switch (spec.type) {
    case 'number':
      return typeof value === 'number'
        ? numberText(value) + unitText(spec.unit)
        : null;
    case 'boolean':
      return value ? t('On') : t('Off');
    case 'color':
      return value === 'transparent'
        ? t('Transparent')
        : String(value).toUpperCase();
    case 'select': {
      const option = spec.options.find((each) => each.value === value);
      if (option) return t(option.label);
      // A ratio or a size of one's own; not a font file, named by an id.
      return spec.preview === 'font' || value === '' ? null : String(value);
    }
    default:
      return null;
  }
}

/** How a value changed: "0 → 35%", its unit said once; null for one that is seen, not read. */
export function changeText(
  spec: PropSpec,
  from: unknown,
  to: unknown,
  t: Translate,
): string | null {
  const after = valueText(spec, to, t);
  const before =
    spec.type === 'number' && typeof from === 'number'
      ? numberText(from)
      : valueText(spec, from, t);
  return before && after ? `${before} → ${after}` : null;
}
