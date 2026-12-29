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
import { FILL_KEYS, FillPart } from '../../../shared/ui/fill-part';
import { BarTile } from '../../../shared/ui/glass';
import { OUTLINE_KEYS, OutlinePart } from '../../../shared/ui/outline-part';
import { PointsButton } from '../../../shared/ui/points-button';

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
 * What a shape shows first: which it is, its fill (a line has none) and its
 * outline.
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
      {values.shape === 'line' ? null : <FillPart photo={photo} step={step} />}
      <OutlinePart photo={photo} step={step} />
      <PointsButton photoId={photo.id} />
    </div>
  );
}

export const shapePart: OwnPart = {
  id: 'shape',
  when: (step) => step.toolId === 'layer:shape',
  Part: ShapePart,
  omit: ['shape', ...FILL_KEYS, ...OUTLINE_KEYS],
};
