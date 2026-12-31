'use client';

import { isGrayedOut, LUT_TOOL, type Step } from '@photo/doc';
import type { Photo } from '@photo/editor';
import type { ComponentType } from 'react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import {
  type LayerValues,
  selectedLayer,
} from '../../../shared/model/layer-values';
import {
  GRADING_TOOL,
  GRAY_TOOL,
  MIXER_TOOL,
  POINT_COLOR_TOOL,
} from '../../../shared/model/stage/color-view';
import { GrayedNote } from '../../../shared/ui/color/color-notes';
import {
  GRADING_SHOWN,
  GradingEditor,
} from '../../../shared/ui/color/grading-editor';
import { GRAY_SHOWN, GrayEditor } from '../../../shared/ui/color/gray-editor';
import { LUT_SHOWN, LutEditor } from '../../../shared/ui/color/lut-editor';
import {
  MIXER_SHOWN,
  MixerEditor,
} from '../../../shared/ui/color/mixer-editor';
import {
  POINT_SHOWN,
  PointEditor,
} from '../../../shared/ui/color/point-editor';

/** A layer of color that is selected, set as the photo's own is in its panel. */
const colorPart = (
  toolId: string,
  Editor: ComponentType<{ of: LayerValues; step: string }>,
  omit: readonly string[],
): OwnPart => ({
  id: toolId.slice('layer:'.length),
  when: (step) => step.toolId === toolId,
  Part: ({ photo, step }: { photo: Photo; step: Step }) =>
    isGrayedOut(photo, step) ? (
      <GrayedNote />
    ) : (
      <Editor of={selectedLayer(photo, step)} step={step.id} />
    ),
  omit,
});

export const mixerPart = colorPart(MIXER_TOOL, MixerEditor, MIXER_SHOWN);
export const pointPart = colorPart(POINT_COLOR_TOOL, PointEditor, POINT_SHOWN);
export const gradingPart = colorPart(
  GRADING_TOOL,
  GradingEditor,
  GRADING_SHOWN,
);
/** A LUT laid over the photo, its own beside it: found and set the same way. */
export const lutPart = colorPart(LUT_TOOL, LutEditor, LUT_SHOWN);
export const grayPart = colorPart(GRAY_TOOL, GrayEditor, GRAY_SHOWN);
