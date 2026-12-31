'use client';

import type { ExpandFill, PlacePoint } from '@photo/doc';
import { layerFrame, msg, type Photo, pressFeature, useT } from '@photo/editor';
import { ANCHOR_OPTIONS, anchorShare, MAX_CANVAS } from '@photo/engine';
import { Link2Icon, Link2OffIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { featureForm } from '../../../shared/lib/feature-forms';
import { lookAtMade, lookAway } from '../../../shared/model/made-look';
import { ColorPicks } from '../../../shared/ui/color/paint-colors';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { LengthNumber } from '../../../shared/ui/length-number';
import { PointPad } from '../../../shared/ui/point-pad';

const ID = 'canvas-size';

type Space = 'color' | 'clear' | 'photo';
const SPACES: readonly { space: Space; name: string }[] = [
  { space: 'color', name: msg('A color') },
  { space: 'clear', name: msg('Nothing') },
  { space: 'photo', name: msg('From the photo') },
];

type Asked = {
  width: number;
  height: number;
  /** Which of the nine points of the photo stays where it is on the canvas. */
  at: PlacePoint;
  space: Space;
  color: string;
};

const anchorAt = ([x, y]: PlacePoint) =>
  ANCHOR_OPTIONS.find(({ value }) => {
    const share = anchorShare(value);
    return share.x === x && share.y === y;
  })?.value ?? 'center';

/** The canvas made larger or smaller round the picture: how large, where the picture stays, and what fills the new space. */
function CanvasSizeForm({
  photo,
  value,
  onChange,
}: {
  photo: Photo;
  value: Asked;
  onChange: (value: Asked) => void;
}) {
  const t = useT();
  const [keep, setKeep] = useState(false);
  const now = layerFrame(photo);
  const { width, height, at, space, color } = value;
  const { id } = photo;
  const [x, y] = [(now.width - width) * at[0], (now.height - height) * at[1]];
  // Its edge on the photo, as it will be.
  useEffect(() => {
    lookAtMade(id, ID, async () => [
      {
        path: [
          {
            closed: true,
            points: [
              { x, y },
              { x: x + width, y },
              { x: x + width, y: y + height },
              { x, y: y + height },
            ],
          },
        ],
        fillRule: 'nonzero',
      },
    ]);
  }, [id, x, y, width, height]);
  useEffect(() => lookAway, []);
  const sized = (size: Partial<Asked>) => {
    const next = { ...value, ...size };
    if (keep) {
      const whole = (n: number) => Math.max(1, Math.round(n));
      if (size.width) next.height = whole((size.width * height) / width);
      else if (size.height) next.width = whole((size.height * width) / height);
    }
    onChange(next);
  };
  const more = width > now.width || height > now.height;
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <PointPad
          label={t('Where the photo stays')}
          value={at}
          onChange={(next) => onChange({ ...value, at: next })}
        />
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5">
          <LengthNumber
            photo={photo}
            frame={now}
            axis="x"
            label={t('Width', undefined, 'place')}
            mark="W"
            value={width}
            min={1}
            max={MAX_CANVAS}
            onChange={(next) => sized({ width: Math.round(next) })}
          />
          <BarTile
            label={t('Keep proportions')}
            pressed={keep}
            onClick={() => setKeep(!keep)}
            icon={
              keep ? (
                <Link2Icon className="size-4" />
              ) : (
                <Link2OffIcon className="size-4" />
              )
            }
            className="row-span-2 size-7 pointer-coarse:size-11"
          />
          <LengthNumber
            photo={photo}
            frame={now}
            axis="y"
            label={t('Height', undefined, 'place')}
            mark="H"
            value={height}
            min={1}
            max={MAX_CANVAS}
            onChange={(next) => sized({ height: Math.round(next) })}
          />
        </div>
      </div>
      {more ? (
        <div className="grid grid-cols-1 gap-2">
          <span className="text-(length:--text-ui) whitespace-nowrap">
            {t('In the new space')}
          </span>
          <div
            role="toolbar"
            aria-label={t('In the new space')}
            className="flex flex-wrap gap-1"
          >
            {SPACES.map((each) => (
              <BarChip
                key={each.space}
                data-space={each.space}
                pressed={space === each.space}
                onClick={() => onChange({ ...value, space: each.space })}
              >
                {t(each.name, undefined, 'new space')}
              </BarChip>
            ))}
          </div>
          {space === 'color' ? (
            <div className="flex items-center">
              <ColorPicks
                photoId={id}
                label={t('Color of the new space')}
                color={color}
                onPick={(next) => onChange({ ...value, color: next })}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const FILL: ExpandFill = 'texture';

export const canvasSizeForm = featureForm<typeof ID, Asked>({
  id: ID,
  start: (photo) => ({
    ...layerFrame(photo),
    at: [0.5, 0.5],
    space: 'color',
    color: '#ffffff',
  }),
  Form: CanvasSizeForm,
  run: (photo, { width, height, at, space, color }) => {
    const now = layerFrame(photo);
    const more = width > now.width || height > now.height;
    return pressFeature(photo.id, ID, {
      width,
      height,
      anchor: anchorAt(at),
      ...(more && space === 'photo'
        ? { fill: FILL }
        : { color: space === 'clear' ? 'transparent' : color }),
    });
  },
});
