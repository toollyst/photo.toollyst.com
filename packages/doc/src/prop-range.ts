import { getLayerSpec, normalizeValue } from '@photo/engine';

/**
 * `value` within the range a layer's number takes (its spec's least and
 * most), so what comes in from a file or a tool keeps the layer's own
 * limits rather than a copy of them.
 */
export function withinRange(kind: string, key: string, value: number): number {
  const spec = getLayerSpec(kind)?.props[key];
  return spec?.type === 'number' ? Number(normalizeValue(spec, value)) : value;
}
