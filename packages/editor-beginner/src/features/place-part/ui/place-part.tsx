'use client';

import {
  type PlaceNumbers,
  type PlacePoint,
  placeNumbers,
  setPlaceNumbers,
  stepOf,
} from '@photo/doc';
import {
  layerFrame,
  msg,
  type Photo,
  pictureAspect,
  ResetButton,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Link2Icon, Link2OffIcon } from 'lucide-react';
import { create } from 'zustand';

import { useStill } from '../../../shared/lib/use/use-still';
import { selectedLayer } from '../../../shared/model/layer-values';
import { BarTile } from '../../../shared/ui/glass';
import { LengthNumber } from '../../../shared/ui/length-number';
import { PointPad } from '../../../shared/ui/point-pad';
import { SettledNumber } from '../../../shared/ui/settled-number';
import { AlignPart } from './align-part';

/** How the numbers are read and set: about which point, and whether the sides go together. The same for whatever is picked next. */
const useHow = create<{ point: PlacePoint; keep: boolean }>(() => ({
  point: [0, 0],
  keep: true,
}));

const FIELDS: readonly {
  key: keyof PlaceNumbers;
  mark: string;
  name: string;
  min: number;
  max: number;
}[] = [
  { key: 'x', mark: 'X', name: msg('Across'), min: -1e6, max: 1e6 },
  { key: 'y', mark: 'Y', name: msg('Down'), min: -1e6, max: 1e6 },
  { key: 'width', mark: 'W', name: msg('Width'), min: 1, max: 1e6 },
  { key: 'height', mark: 'H', name: msg('Height'), min: 1, max: 1e6 },
  { key: 'rotation', mark: '∠', name: msg('Angle'), min: -360, max: 360 },
];

/** The value of a layer that says where it is. */
export const PLACE_KEY = 'placement';

/**
 * Where what is picked is and how big, in the document's unit, each to be
 * typed: its place by what shows of it, about one of nine points. Nothing
 * for what has no box to move.
 */
export function PlacePart({
  photo: now,
  ids,
}: {
  photo: Photo;
  ids: readonly string[];
}) {
  const t = useT();
  const photo = useStill(now);
  const { point, keep } = useHow();
  const options = { frame: layerFrame(photo), pictureAspect, point };
  const numbers = placeNumbers(photo, ids, options);
  if (!numbers) return null;
  const step = ids.length === 1 ? stepOf(photo, ids[0]) : undefined;
  const layer = step && selectedLayer(now, step);
  return (
    <section
      aria-label={t('Place and size')}
      className="grid grid-cols-1 gap-1.5 pr-2 pb-3"
    >
      <div className="relative mr-4 flex h-9 items-end pb-1 pointer-coarse:mr-9">
        <h3 className="text-xs font-medium whitespace-nowrap">
          {t('Place and size')}
        </h3>
        {layer?.changed(PLACE_KEY) ? (
          <ResetButton
            label={t('Reset {name}', { name: t('Place and size') })}
            onClick={() => layer.reset([PLACE_KEY])}
          />
        ) : null}
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-center gap-1.5">
        <PointPad
          label={t('Point the numbers are of')}
          value={point}
          onChange={(next) => useHow.setState({ point: next })}
          className="row-span-3"
        />
        {FIELDS.map(({ key, mark, name, min, max }) => {
          const field = {
            label: t(name, undefined, 'place'),
            mark,
            min,
            max,
            onChange: (to: number) => {
              usePhotoStore
                .getState()
                .edit(now.id, (document) =>
                  setPlaceNumbers(
                    document,
                    ids,
                    { [key]: to },
                    { ...options, keep },
                  ),
                );
            },
          };
          return key === 'rotation' ? (
            <SettledNumber
              key={key}
              {...field}
              value={Math.round(numbers[key] * 10) / 10}
            />
          ) : (
            <LengthNumber
              key={key}
              {...field}
              photo={photo}
              frame={options.frame}
              axis={key === 'x' || key === 'width' ? 'x' : 'y'}
              place={key === 'x' || key === 'y'}
              value={numbers[key]}
            />
          );
        })}
        <BarTile
          label={t('Keep proportions')}
          pressed={keep}
          onClick={() => useHow.setState({ keep: !keep })}
          icon={
            keep ? (
              <Link2Icon className="size-4" />
            ) : (
              <Link2OffIcon className="size-4" />
            )
          }
          className="size-7 justify-self-end pointer-coarse:size-11"
        />
      </div>
      {ids.length === 1 ? <AlignPart plain photo={now} ids={ids} /> : null}
    </section>
  );
}
