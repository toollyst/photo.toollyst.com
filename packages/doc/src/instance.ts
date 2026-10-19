import type { Placement } from '@photo/engine';

import type { PhotoDocument } from './document';
import type { Edit } from './edit';
import { addLayer } from './layers';

export const INSTANCE_TOOL = 'layer:instance';

/**
 * A new layer on top drawing the layer `of` (a step or a layer's id) again,
 * as a symbol instance or a linked smart object: `placement` moves it from
 * where the original is (the whole picture: right over it). One undo; the
 * instance's step id. Null when there is no such layer.
 */
export function addInstance(
  photo: PhotoDocument,
  of: string,
  placement?: Placement,
): Edit<string> | null {
  const exists =
    photo.steps.some((step) => step.id === of) || !!photo.groups[of];
  if (!exists) return null;
  return addLayer(
    { ...photo, selection: { kind: 'output' } },
    {
      toolId: INSTANCE_TOOL,
      values: { of, ...(placement ? { placement } : {}) },
      name: 'Instance',
    },
    [],
  );
}
