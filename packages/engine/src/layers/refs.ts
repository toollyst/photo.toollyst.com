import type { LayerData } from '../core/types';
import { isMaskable, layerSchema } from './define';
import { getLayerSpec } from './index';
import { MODEL_MASKS } from './mask';

/** Whether this layer loads a model or other large code to run, e.g. for a subject mask. */
export function isHeavyLayer(layer: LayerData): boolean {
  const spec = getLayerSpec(layer.kind);
  if (!spec) return false;
  return (
    spec.heavy === true ||
    (isMaskable(spec) && MODEL_MASKS.includes(String(layer.props.mask)))
  );
}

/** Whether any of these layers loads a model or other large code to run. */
export const hasHeavyLayer = (layers: readonly LayerData[]): boolean =>
  layers.some(isHeavyLayer);

/** Ids of other photos these layers read, from their `photos` props. */
export function photoRefs(layers: readonly LayerData[]): string[] {
  const ids = new Set<string>();
  for (const layer of layers) {
    const spec = getLayerSpec(layer.kind);
    if (!spec) continue;
    for (const [key, prop] of Object.entries(layerSchema(spec))) {
      if (prop.type !== 'photos') continue;
      const value = layer.props[key];
      if (Array.isArray(value)) {
        for (const id of value) if (typeof id === 'string' && id) ids.add(id);
      }
    }
  }
  return [...ids];
}

/** Ids of the assets (kept pixels) these layers draw, from their `asset` props. */
export function assetRefs(layers: readonly LayerData[]): string[] {
  const ids = new Set<string>();
  for (const layer of layers) {
    const spec = getLayerSpec(layer.kind);
    if (!spec) continue;
    for (const [key, prop] of Object.entries(layerSchema(spec))) {
      const value = layer.props[key];
      if (prop.type === 'asset' && typeof value === 'string' && value) {
        ids.add(value);
      }
    }
  }
  return [...ids];
}
