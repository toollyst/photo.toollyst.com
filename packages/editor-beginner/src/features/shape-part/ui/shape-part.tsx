'use client';

import type { Step } from '@photo/doc';
import { msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import { valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import {
  ArrowRightIcon,
  CircleIcon,
  MessageSquareIcon,
  MinusIcon,
  PentagonIcon,
  SquareIcon,
  StarIcon,
} from 'lucide-react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { BarChip, BarTile, Swatch } from '../../../shared/ui/glass';
import { PointsButton } from '../../../shared/ui/points-button';
import { FILLS, fillIn, OUTLINE, paintOf } from '../lib/fills';

/** Every shape, by the option of the layer it is. */
const SHAPES = [
  { shape: 'rect', name: msg('Rectangle'), icon: SquareIcon },
  { shape: 'ellipse', name: msg('Ellipse'), icon: CircleIcon },
  { shape: 'polygon', name: msg('Polygon'), icon: PentagonIcon },
  { shape: 'star', name: msg('Star'), icon: StarIcon },
  { shape: 'bubble', name: msg('Speech bubble'), icon: MessageSquareIcon },
  { shape: 'arrow', name: msg('Arrow'), icon: ArrowRightIcon },
  { shape: 'line', name: msg('Line'), icon: MinusIcon },
] as const;

/**
 * What a shape shows first: which it is, a fill to pick at once (a line has
 * none) and an outline. Any other color is in the form.
 */
function ShapePart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const tool = getTool(step.toolId);
  const values = tool ? valuesOf(tool, step) : step.values;
  const set = (changes: Record<string, unknown>) =>
    usePhotoStore.getState().editStepProps(
      photo.id,
      step.id,
      Object.entries(changes).map(([prop, value]) => [`layer.${prop}`, value]),
    );
  const outlined = Number(values.strokeWidth) > 0;
  const fill = fillIn(values);
  return (
    <div className="grid grid-cols-1 gap-3">
      <div role="toolbar" aria-label={t('Shape')} className="grid grid-cols-7">
        {SHAPES.map(({ shape, name, icon: Icon }) => (
          <BarTile
            key={shape}
            label={t(name)}
            pressed={values.shape === shape}
            onClick={() => set({ shape })}
            icon={<Icon className="size-4" />}
            className="w-full max-w-9 justify-self-center pointer-coarse:h-11 pointer-coarse:max-w-11"
          />
        ))}
      </div>
      {values.shape === 'line' ? null : (
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="flex">
            {FILLS.map((each) => (
              <Swatch
                key={each.name}
                paint={paintOf(each.values)}
                label={t(each.name)}
                selected={each === fill}
                onClick={() => set(each.values)}
              />
            ))}
          </span>
          <BarChip
            pressed={outlined}
            onClick={() => set(outlined ? { strokeWidth: 0 } : OUTLINE)}
          >
            <span
              aria-hidden="true"
              className="size-3.5 rounded-full border-2 border-current"
            />
            {t('Outline')}
          </BarChip>
        </div>
      )}
      <PointsButton photoId={photo.id} />
    </div>
  );
}

export const shapePart: OwnPart = {
  id: 'shape',
  when: (step) => step.toolId === 'layer:shape',
  Part: ShapePart,
  omit: ['shape'],
};
