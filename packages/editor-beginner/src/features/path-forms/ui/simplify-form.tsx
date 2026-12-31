'use client';

import {
  layerFrame,
  msg,
  type Photo,
  pressFeature,
  simplifiedOutlines,
  useT,
} from '@photo/editor';
import { useCallback, useId } from 'react';

import { featureForm } from '../../../shared/lib/feature-forms';
import { say } from '../../../shared/lib/say';
import { useMadeLook } from '../../../shared/model/made-look';
import {
  type Line,
  lineOfPhoto,
  useLine,
} from '../../../shared/model/tools/photo-line';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says } from '../../../shared/ui/ways';
import { useMade } from '../model/use-made';

/** How far the line may stray (pixels of the photo), and the turn (degrees) that stays a corner. */
type SimplifyPick = { px: number; corner: number };

const shorterOf = (photo: Photo) => {
  const { width, height } = layerFrame(photo);
  return Math.min(width, height);
};

const settingsOf = (short: number, { px, corner }: SimplifyPick) => ({
  tolerance: (100 * px) / short,
  corner,
});

const FINER = 2;

const NO_FEWER = msg('It can’t be drawn with fewer points.');

const pointsIn = (line: Line | null) =>
  line?.path.reduce((sum, { points }) => sum + points.length, 0) ?? 0;

/** Simplify: how far the line may stray, and how few points it then has; what comes of it is outlined on the photo. */
function SimplifyForm({
  photo,
  value,
  onChange,
}: {
  photo: Photo;
  value: SimplifyPick;
  onChange: (value: SimplifyPick) => void;
}) {
  const t = useT();
  const id = useId();
  const short = shorterOf(photo);
  const most = Math.max(10, Math.round(short / 20));
  const { px, corner } = value;
  const photoId = photo.id;
  const make = useCallback(
    (stepId: string) =>
      simplifiedOutlines(photoId, settingsOf(short, { px, corner }), stepId),
    [photoId, short, px, corner],
  );
  const made = useMade(photo, 'simplify-path', make);
  const before = pointsIn(useLine(photoId));
  return (
    <div className="grid grid-cols-1 gap-1.5">
      <ValueLine
        id={`${id}-far`}
        name={t('May stray')}
        unit="px"
        value={px}
        least={1}
        most={most}
        toSlider={(at) => (at / most) ** (1 / FINER)}
        fromSlider={(at) => Math.max(1, Math.round(at ** FINER * most))}
        onChange={(next) => onChange({ ...value, px: next })}
      />
      <ValueLine
        id={`${id}-corner`}
        name={t('Corners from')}
        unit="°"
        value={corner}
        least={1}
        most={180}
        toSlider={(at) => at / 180}
        fromSlider={(at) => Math.max(1, Math.round(at * 180))}
        onChange={(next) => onChange({ ...value, corner: next })}
      />
      <Says>
        {before && made
          ? made.points < before
            ? t('{before} points → {after}', { before, after: made.points })
            : t(NO_FEWER)
          : t('A turn sharper than this stays a corner.')}
      </Says>
    </div>
  );
}

export const simplifyForm = featureForm<'simplify-path', SimplifyPick>({
  id: 'simplify-path',
  start: (photo) => ({
    px: Math.max(1, Math.round(shorterOf(photo) / 400)),
    corner: 30,
  }),
  Form: SimplifyForm,
  run: async (photo, value) => {
    const { look } = useMadeLook.getState();
    if (
      look?.by === 'simplify-path' &&
      look.points >= pointsIn(lineOfPhoto(photo))
    ) {
      say(NO_FEWER);
      return false;
    }
    return pressFeature(
      photo.id,
      'simplify-path',
      settingsOf(shorterOf(photo), value),
    );
  },
});
