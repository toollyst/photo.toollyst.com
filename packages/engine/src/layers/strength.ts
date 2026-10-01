import type { LayerData } from '../core/types';
import { getLayerSpec } from './index';
import { isHeavyLayer } from './refs';

/**
 * Whether these layers only change how the pixels look: no size change, no
 * box of their own (text, a blurred area), no model. Such steps can be
 * dialed down with `atStrength`.
 */
export const isLookOnly = (layers: readonly LayerData[]): boolean =>
  layers.length > 0 &&
  layers.every((layer) => {
    const spec = getLayerSpec(layer.kind);
    return spec?.role === 'pixel' && !isHeavyLayer(layer) && !spec.handles;
  });

/**
 * The layers at `amount` (0–1) of their effect: each pixel layer's opacity
 * scaled, so its result mixes that much over what is under it.
 */
export function atStrength(
  layers: readonly LayerData[],
  amount: number,
): LayerData[] {
  if (amount >= 1) return [...layers];
  const k = Math.max(0, amount);
  return layers.map((layer) =>
    getLayerSpec(layer.kind)?.role === 'pixel'
      ? {
          ...layer,
          props: {
            ...layer.props,
            opacity: Number(layer.props.opacity ?? 100) * k,
          },
        }
      : layer,
  );
}
