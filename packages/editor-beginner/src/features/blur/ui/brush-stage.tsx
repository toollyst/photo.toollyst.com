'use client';

import { editStepProps } from '@photo/doc';
import {
  BrushHandles,
  stepMade,
  type ToolStageProps,
  usePhotoStore,
  useT,
} from '@photo/editor';
import type { Stroke } from '@photo/engine';
import { useState } from 'react';

import { BLUR_BRUSH } from '../../../shared/model/stage/blur';
import { usePlaced } from '../lib/use-placed';
import { useBlurTools } from '../model/options';

const STROKES = 'layer.focusStrokes';
const SHARP = '#000000';
const BLURRY = '#ffffff';

/**
 * Paints what stays sharp, or what is blurred, over what the depth says.
 * What was painted is tinted until the photo has it.
 */
export function BrushStage({ photoId, image }: ToolStageProps) {
  const t = useT();
  const step = usePlaced(photoId, 'depth');
  const [fresh, setFresh] = useState<readonly Stroke[]>([]);
  if (!step) return null;
  const paint = async (
    { erase, ...stroke }: Stroke,
    { alt }: { alt: boolean },
  ) => {
    const painted: Stroke = {
      ...stroke,
      erase: false,
      soft: useBlurTools.getState().soft,
      // ⌥ paints the other way.
      color: !!erase !== alt ? BLURRY : SHARP,
    };
    setFresh((now) => [...now, painted]);
    const store = usePhotoStore.getState();
    store.edit(photoId, (photo) => {
      // Onto its strokes as they are now: an agent may have added some.
      const own = photo.steps.find(({ id }) => id === step.id);
      const strokes = (own?.values.focusStrokes ?? []) as Stroke[];
      const edit = editStepProps(photo, step.id, [
        [STROKES, [...strokes, painted]],
      ]);
      return edit && { ...edit, key: undefined };
    });
    await stepMade(photoId, step.id);
    setFresh((now) => now.filter((each) => each !== painted));
  };
  return (
    <BrushHandles
      tool={BLUR_BRUSH}
      strokes={fresh}
      feather={0}
      invert={false}
      tinted
      bothPaint
      bar={false}
      image={image}
      label={t('Sharp or blurry brush')}
      about={t(
        'Paint what should be sharp, or blurry. ⌥ paints the other way.',
      )}
      onStroke={(stroke, how) => void paint(stroke, how)}
    />
  );
}
