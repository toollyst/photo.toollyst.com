'use client';

import type { Step } from '@photo/doc';
import type { Photo } from '@photo/editor';
import type { ComponentType } from 'react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import {
  type LayerValues,
  selectedLayer,
} from '../../../shared/model/layer-values';
import { CURVE_LAYER } from '../../../shared/model/stage/curve-view';
import {
  CURVE_SHOWN,
  CurveEditor,
} from '../../../shared/ui/color/curve-editor';
import {
  LEVELS_SHOWN,
  LevelsEditor,
} from '../../../shared/ui/color/levels-editor';
import { ThresholdEditor } from '../../../shared/ui/color/threshold-editor';

/** A layer that is set by the histogram of what comes into it, as the photo's own is in its panel. */
const tonePart = (
  toolId: string,
  Editor: ComponentType<{ of: LayerValues }>,
  omit: readonly string[],
): OwnPart => ({
  id: toolId.slice('layer:'.length),
  when: (step) => step.toolId === toolId,
  Part: ({ photo, step }: { photo: Photo; step: Step }) => (
    <Editor of={selectedLayer(photo, step)} />
  ),
  omit,
});

export const levelsPart = tonePart('layer:levels', LevelsEditor, LEVELS_SHOWN);
export const curvePart = tonePart(CURVE_LAYER, CurveEditor, CURVE_SHOWN);
export const thresholdPart = tonePart('layer:threshold', ThresholdEditor, [
  'level',
]);
