import { getLayerSpec, layerKindOf } from '@photo/engine';

import type { Step } from '../document';

/**
 * Whether a step is a thing laid on the photo (text, a shape, a picture, a
 * fill, a gradient), not a change of what is under it; a retouching layer
 * draws, but what it draws is the photo's.
 */
export function isThingStep({ toolId }: Pick<Step, 'toolId'>): boolean {
  const spec = getLayerSpec(layerKindOf(toolId) ?? '');
  return !!spec && !spec.retouch && (!!spec.overlay || !!spec.content);
}
