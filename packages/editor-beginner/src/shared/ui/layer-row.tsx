'use client';

import { ValueRow } from '@photo/editor';
import { fieldSpec, type PropSpec } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { LayerValues } from '../model/layer-values';

/** One value of a layer in a control of its own: its slider, marked while it is changed and put back alone. */
export function LayerRow({
  of,
  toolId,
  field,
  name,
  short,
  track,
}: {
  of: LayerValues;
  toolId: string;
  field: string;
  /** Its name here, in English, where its layer's own says too little. */
  name?: string;
  /** Its name where the rest of it is said over it. */
  short?: string;
  /** Its slider's band of color, as a class. */
  track?: string;
}) {
  const tool = getTool(toolId);
  if (!tool) return null;
  const spec = {
    ...fieldSpec(tool, field),
    ...(name ? { label: name } : {}),
    hint: undefined,
  } as PropSpec;
  return (
    <ValueRow
      id={`${of.laid ?? of.photoId}-${toolId.slice('layer:'.length)}-${field}`}
      field={field}
      spec={spec}
      short={short}
      track={track}
      value={of.values[field]}
      changed={of.changed(field) ? 'value' : undefined}
      onChange={(next) => of.set({ [field]: next })}
      onReset={() => of.reset([field])}
      without={of.without([field])}
    />
  );
}
