'use client';

import { SHARPEN_TOOL, type Step } from '@photo/doc';
import type { Photo } from '@photo/editor';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { selectedLayer } from '../../../shared/model/layer-values';
import {
  SHARPEN_SHOWN,
  SharpenEditor,
} from '../../../shared/ui/color/sharpen-editor';

/** A Sharpen layer: judged at 100 %, and the edges its Masking keeps to, as in the photo's own panel. */
export const sharpenPart: OwnPart = {
  id: 'sharpen',
  when: (step) => step.toolId === SHARPEN_TOOL,
  Part: ({ photo, step }: { photo: Photo; step: Step }) => (
    <SharpenEditor
      toolId={step.toolId}
      of={{ ...selectedLayer(photo, step), laid: step.id }}
    />
  ),
  omit: SHARPEN_SHOWN,
};
