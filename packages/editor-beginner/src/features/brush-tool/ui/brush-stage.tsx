'use client';

import type { Step } from '@photo/doc';
import {
  addLayer,
  BrushHandles,
  isStepLocked,
  isStepOn,
  msg,
  type ToolStageProps,
  translate,
  usePhotoStore,
  useT,
} from '@photo/editor';
import type { Stroke } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { PAINT_LAYER, usePaint } from '../../../shared/model/paint';

/** The paint layer selected on a photo now, which the next stroke goes on. */
function paintOn(photoId: string): Step | undefined {
  const photo = usePhotoStore.getState().photos[photoId];
  const { selection } = photo ?? {};
  if (selection?.kind !== 'step') return undefined;
  const step = photo.steps.find((each) => each.id === selection.stepId);
  return step?.toolId === PAINT_LAYER ? step : undefined;
}

const strokesOf = (step: Step | undefined) =>
  (step?.values.strokes as Stroke[] | undefined) ?? [];

/** Whether a stroke shows if painted now; when not, why, and what to do. */
function canPaint(photoId: string): boolean {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = paintOn(photoId);
  if (!photo || !step) return !!photo;
  const locked = isStepLocked(photo, step);
  if (!locked && isStepOn(photo, step)) return true;
  toast.add({
    type: 'info',
    title: locked
      ? translate('This layer is locked')
      : translate('This layer is hidden'),
    description: locked
      ? translate('Unlock it to paint on it.')
      : translate('Show it to paint on it.'),
  });
  return false;
}

function paint(photoId: string, stroke: Stroke) {
  const store = usePhotoStore.getState();
  const colored = { ...stroke, color: usePaint.getState().color, soft: 20 };
  const step = paintOn(photoId);
  if (step) {
    // Onto its strokes as they are now: an agent may have added some.
    store.editStepProp(
      photoId,
      step.id,
      'layer.strokes',
      [...strokesOf(step), colored],
      { separate: true },
    );
    return;
  }
  const photo = store.photos[photoId];
  if (!photo) return;
  addLayer(photo, {
    toolId: PAINT_LAYER,
    name: msg('Paint'),
    values: { strokes: [colored] },
  });
}

/** Paint, over the photo. */
export function BrushStage({ photoId, image }: ToolStageProps) {
  const t = useT();
  const step = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return photo && paintOn(photoId);
  });
  return (
    <BrushHandles
      tool="brush"
      strokes={strokesOf(step)}
      feather={0}
      invert={false}
      tinted={false}
      image={image}
      label={t('Brush')}
      bar={false}
      onPress={() => canPaint(photoId)}
      onStroke={(stroke) => paint(photoId, stroke)}
    />
  );
}
