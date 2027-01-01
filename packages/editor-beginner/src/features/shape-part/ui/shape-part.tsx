'use client';

import type { Step } from '@photo/doc';
import { type Photo, usePhotoStore, useT } from '@photo/editor';
import { valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { SHAPE_KINDS } from '../../../shared/model/shape-kinds';
import { FILL_KEYS, FillPart } from '../../../shared/ui/fill-part';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { OUTLINE_KEYS, OutlinePart } from '../../../shared/ui/outline-part';
import { PointsButton } from '../../../shared/ui/points-button';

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
  const isPiece =
    values.shape === 'ellipse' &&
    (Number(values.pieEnd) - Number(values.pieStart)) % 360 !== 0;
  return (
    <div className="grid grid-cols-1 gap-3">
      <div role="toolbar" aria-label={t('Shape')} className="grid grid-cols-7">
        {SHAPE_KINDS.map(({ shape, name, icon: Icon }) => (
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
      {isPiece ? (
        <div className="flex flex-wrap gap-1">
          <BarChip
            onClick={() =>
              set({ pieStart: values.pieEnd, pieEnd: values.pieStart })
            }
          >
            {t('The other piece')}
          </BarChip>
          <BarChip onClick={() => set({ pieStart: 0, pieEnd: 360 })}>
            {t('The whole ellipse')}
          </BarChip>
        </div>
      ) : null}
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
