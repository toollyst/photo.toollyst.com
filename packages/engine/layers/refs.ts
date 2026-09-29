import type { LayerData } from '../core/types';
import { layerSchema } from './define';
import { getLayerSpec } from './index';

/** Whether any of these layers loads a model or other large code to run. */
export const hasHeavyLayer = (layers: readonly LayerData[]): boolean =>
  layers.some((layer) => getLayerSpec(layer.kind)?.heavy === true);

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
