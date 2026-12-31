'use client';

import {
  isGrayedOut,
  ownStepsOf,
  removeStep,
  type Step,
  toggleStep,
} from '@photo/doc';
import { type Photo, useHeldTool, usePhotoStore, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { cn } from '@photo/ui/lib/utils';
import { IconButton } from '@photo/ui-fields';
import { EyeIcon, EyeOffIcon, PipetteIcon, Trash2Icon } from 'lucide-react';
import { ownPoint } from '../../../shared/model/layer-values';
import {
  isPickGrayed,
  POINT_COLOR_TOOL,
  POINT_PICK,
  shownPoint,
  togglePointPick,
  useColorView,
} from '../../../shared/model/stage/color-view';
import { triedHeld } from '../../../shared/model/tools/held';
import { GrayedNote } from '../../../shared/ui/color/color-notes';
import { PointEditor } from '../../../shared/ui/color/point-editor';
import { Swatch } from '../../../shared/ui/glass';

/** What a picked color is moved by. */
const POINT_MOVES = ['hue', 'saturation', 'lightness'] as const;

export const pointsOf = (photo: Pick<Photo, 'steps' | 'groups'>) =>
  ownStepsOf(photo, POINT_COLOR_TOOL);

/** One color's step changed by its id, unless it is locked. */
function change(
  photoId: string,
  stepId: string,
  make: typeof toggleStep | typeof removeStep,
) {
  usePhotoStore.getState().edit(photoId, (photo) => {
    const index = photo.steps.findIndex(({ id }) => id === stepId);
    if (photo.steps[index]?.locked) {
      triedHeld();
      return null;
    }
    return make(photo, index);
  });
}

/** The colors picked on the photo, as many as there are: the one shown is set under them. */
export function PointColors({ photo }: { photo: Photo }) {
  const t = useT();
  const { point, again } = useColorView();
  const held = useHeldTool(photo.id) === POINT_PICK;
  const points = pointsOf(photo);
  // Nothing in it would be seen: those there are, and a new one.
  if (
    points.length
      ? points.every((each) => isGrayedOut(photo, each))
      : isPickGrayed(photo)
  ) {
    return <GrayedNote />;
  }
  const shown = shownPoint(points, point);
  const picking = held && again === null;
  if (!shown) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={picking}
        onClick={() => togglePointPick(photo.id, null)}
        className="w-full aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:h-11"
      >
        <PipetteIcon />
        {t('Pick a color on the photo')}
      </Button>
    );
  }
  const nameOf = (step: Step, index: number) =>
    step.enabled
      ? t('Picked color {number}', { number: index + 1 })
      : t('Picked color {number}, off', { number: index + 1 });
  return (
    <div className="grid grid-cols-1 gap-2.5">
      <div className="flex items-start gap-1.5">
        <fieldset
          aria-label={t('Picked colors')}
          className="flex min-w-0 flex-1 flex-wrap gap-y-1.5 py-1.25 pointer-coarse:gap-y-3 pointer-coarse:py-1.5"
        >
          {points.map((step, index) => {
            const of = ownPoint(photo, step);
            return (
              <span
                key={step.id}
                className={cn('grid', !step.enabled && 'opacity-40')}
              >
                <Swatch
                  paint={String(of.values.color)}
                  label={nameOf(step, index)}
                  // What it does to its color, all of it; the color stays picked.
                  without={of.without(POINT_MOVES)}
                  selected={step === shown}
                  onClick={() => useColorView.setState({ point: step.id })}
                />
              </span>
            );
          })}
        </fieldset>
        <IconButton
          label={t('Pick another color on the photo')}
          icon={<PipetteIcon />}
          aria-pressed={picking}
          onClick={() => togglePointPick(photo.id, null)}
          className="size-8 shrink-0 aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:size-11"
        />
      </div>
      <PointEditor
        of={ownPoint(photo, shown)}
        step={shown.id}
        aside={
          <>
            <IconButton
              label={
                shown.enabled ? t('Hide this color') : t('Show this color')
              }
              icon={shown.enabled ? <EyeIcon /> : <EyeOffIcon />}
              onClick={() => change(photo.id, shown.id, toggleStep)}
              className="size-8 shrink-0 pointer-coarse:size-11"
            />
            <IconButton
              label={t('Remove this color')}
              icon={<Trash2Icon />}
              onClick={() => change(photo.id, shown.id, removeStep)}
              className="size-8 shrink-0 pointer-coarse:size-11"
            />
          </>
        }
      />
    </div>
  );
}
