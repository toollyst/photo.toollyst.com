import { keyAt, opacityOf, timelineOf } from '@photo/doc';
import { type Photo, usePlayer, useT } from '@photo/editor';
import { type TrackChannel, trackAt, VIEW_TRACK } from '@photo/engine';

import { editMotion, lengthOf } from '../model/motion';
import type { MomentValue } from '../ui/moment-values';

/** How a layer, or the whole picture, is at the moment shown; set, a key of that moment. */
export function useMomentValues(
  photo: Photo,
  ids: readonly string[],
): MomentValue[] {
  const t = useT();
  const time = usePlayer((s) => s.time);
  if (ids.length !== 1) return [];
  const [id] = ids;
  const { duration } = lengthOf(photo);
  const track = timelineOf(photo)?.timeline.tracks.find(
    (each) => each.id === id,
  ) ?? { id };
  const state = trackAt(
    { ...track, start: undefined, end: undefined },
    Math.min(time, duration - 1e-3),
    duration,
  );
  const isView = id === VIEW_TRACK;
  const value = (
    channel: TrackChannel,
    name: string,
    unit: string,
    is: number,
    [min, max]: readonly [number, number],
    /** What a unit of it is of what is kept. */
    of = 1,
  ): MomentValue => ({
    name,
    unit,
    value: is / of,
    min,
    max,
    onChange: (to) =>
      editMotion(photo.id, (now) =>
        keyAt(now, id, time, { [channel]: to * of }),
      ),
  });
  return [
    value('x', t('Across'), '%', state.x, [-200, 200], 0.01),
    value('y', t('Down'), '%', state.y, [-200, 200], 0.01),
    value('scale', t('Size'), '%', state.scale, [1, 1000]),
    value('rotation', t('Turned'), '°', state.rotation, [-3600, 3600]),
    ...(isView
      ? []
      : [
          value(
            'opacity',
            t('Opacity'),
            '%',
            state.opacity ?? opacityOf(photo, id),
            [0, 100],
          ),
        ]),
  ];
}
