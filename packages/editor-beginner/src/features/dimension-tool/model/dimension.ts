import {
  addLayer,
  chained,
  editStepProps,
  type PhotoDocument,
  type Step,
  selectedThing,
} from '@photo/doc';
import { layerFrame, type Photo, usePhotoStore } from '@photo/editor';
import {
  dimensionAmount,
  type FormValues,
  type Line,
  type Size,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { create } from 'zustand';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';

/*
 * What is measured on the photo and how it is written. A dimension is a
 * layer: it says what is between its places however it is moved, and the
 * next is written as the last was, at the same scale.
 */

export const DIMENSION_TOOL = 'layer:dimension';

export type Measuring = 'linear' | 'angular' | 'radial';

/** What is measured, for this visit. */
export const useMeasuring = create<{ way: Measuring }>(() => ({
  way: 'linear',
}));

/** How many places each takes: an angle its corner, then a place on each side. */
export const PLACES: Readonly<Record<Measuring, number>> = {
  linear: 2,
  angular: 3,
  radial: 2,
};

export const dimensionValues = (step: Step): FormValues => {
  const tool = getTool(step.toolId);
  return tool ? valuesOf(tool, step) : step.values;
};

/** How a dimension is written, from one to the next. */
const LOOK = [
  'unit',
  'ppi',
  'scale',
  'precision',
  'showUnit',
  'prefix',
  'suffix',
  'color',
  'halo',
  'lineWidth',
  'ends',
  'endSize',
  'font',
  'fontSize',
  'textColor',
  'textPosition',
] as const;

const dimensionsOn = (photo: Pick<PhotoDocument, 'steps'>) =>
  photo.steps.filter(({ toolId }) => toolId === DIMENSION_TOOL);

/** The dimension selected; null when something else is. */
export const dimensionStep = (photo: Photo): Step | null => {
  const thing = selectedThing(photo);
  return thing?.toolId === DIMENSION_TOOL ? thing : null;
};

/** How the next is written: as the one selected, or the last there is; the first in the photo's units, in a color that shows. */
export function lookOf(photo: Photo, inkOf: () => string): FormValues {
  const like = dimensionStep(photo) ?? dimensionsOn(photo).at(-1);
  if (like) {
    const values = dimensionValues(like);
    return Object.fromEntries(LOOK.map((key) => [key, values[key]]));
  }
  const { units, ppi } = photo.layout ?? {};
  const ink = inkOf();
  return {
    ...(units && units !== '%' ? { unit: units } : {}),
    ...(ppi ? { ppi } : {}),
    color: ink,
    textColor: ink,
    halo: ink === '#ffffff' ? '#000000' : '#ffffff',
  };
}

const line = (a: XY, b: XY, { width, height }: Size): Line => ({
  x1: a.x / width,
  y1: a.y / height,
  x2: b.x / width,
  y2: b.y / height,
});

/** The values of one through places of the photo, in its pixels. */
export function measured(
  way: Measuring,
  places: readonly XY[],
  frame: Size,
  look: FormValues,
): FormValues {
  const [a, b, c = b] = places;
  const own: FormValues =
    way === 'angular'
      ? {
          line: line(a, b, frame),
          arm: line(a, c, frame),
          // The arc stands where the shorter side ends, or nearer.
          offset: Math.min(
            18,
            (60 *
              Math.min(
                Math.hypot(b.x - a.x, b.y - a.y),
                Math.hypot(c.x - a.x, c.y - a.y),
              )) /
              Math.min(frame.width, frame.height),
          ),
        }
      : { line: line(a, b, frame), offset: 0 };
  const tool = getTool(DIMENSION_TOOL);
  const values = { ...look, ...own, dimension: way };
  return tool ? valuesOf(tool, { toolId: DIMENSION_TOOL, values }) : values;
}

/** Writes one on the photo, on a layer of its own. */
export const putDimension = (photoId: string, values: FormValues) =>
  usePhotoStore.getState().edit(photoId, (now, others) => {
    const edit = addLayer(
      // Not onto the layer selected: each is a layer people can move.
      { ...now, selection: { kind: 'output' } },
      { toolId: DIMENSION_TOOL, values, name: 'Dimension' },
      others,
    );
    return edit && { ...edit, live: true };
  });

/** The length written on one: in its units, at its scale. */
export const lengthOf = (photo: Photo, step: Step) => {
  const values = dimensionValues(step);
  return dimensionAmount(values, layerFrame(photo)) * Number(values.scale);
};

/**
 * What one measures is so long in truth: its scale follows, and that of
 * every other that was at the same scale. One undo.
 */
export function putTrueLength(photoId: string, stepId: string, length: number) {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = photo?.steps.find(({ id }) => id === stepId);
  if (!photo || !step) return;
  const own = dimensionValues(step);
  const amount = dimensionAmount(own, layerFrame(photo));
  if (!(amount > 0 && length > 0)) return;
  const scale = Number((length / amount).toPrecision(10));
  const same = dimensionsOn(photo).filter((each) => {
    const values = dimensionValues(each);
    return (
      each.id === stepId ||
      (['scale', 'unit', 'ppi'] as const).every(
        (key) => values[key] === own[key],
      )
    );
  });
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = chained(
      now,
      same.map(
        ({ id }) =>
          (doc) =>
            editStepProps(doc, id, [['layer.scale', scale]]),
      ),
    );
    return edit && { ...edit, label: 'Set the scale' };
  });
}

/** One written in another unit: as long as it was, said in that. */
export const putUnit = (photoId: string, stepId: string, unit: string) =>
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = editStepProps(now, stepId, [['layer.unit', unit]]);
    return edit && { ...edit, label: 'Dimension units', key: undefined };
  });
