import {
  addCountGroup,
  addCounts,
  addRecords,
  countsMeasured,
  lineValues,
  measureLine,
  moveCount,
  removeCount,
  straightenAlong,
} from '@photo/doc';
import {
  layerFrame,
  measureSelected,
  type Photo,
  recordSelection,
  translate,
  usePhotoStore,
} from '@photo/editor';
import { lineMeasure, type Size } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import type { Ends } from '../../../shared/ui/stage/line-stage';

/*
 * Measuring on the photo: a line between two places, which is looked at and
 * not drawn, and marks counted one press at a time or one for each place a
 * selection is in. What is measured is kept in the photo's record.
 */

type Measuring = {
  /** The line there is on a photo. */
  line: { photoId: string; ends: Ends } | null;
  /** The group marks go in; the last when it isn't of the photo. */
  group: string | null;
  /** The least place that is counted, in pixels. */
  least: number;
};

export const useMeasure = create<Measuring>(() => ({
  line: null,
  group: null,
  least: 10,
}));

export const useLineOn = (photoId: string) =>
  useMeasure((s) => (s.line?.photoId === photoId ? s.line.ends : null));

export const setLine = (photoId: string, ends: Ends | null) =>
  useMeasure.setState({ line: ends && { photoId, ends } });

const { getState } = usePhotoStore;

/** A line as it is said. */
export const saidOf = (photo: Photo, { a, b }: Ends) =>
  measureLine(photo, a, b, layerFrame(photo));

export function recordLine(photo: Photo, { a, b }: Ends) {
  const frame = layerFrame(photo);
  const on = ({ x, y }: XY) => ({ x: x * frame.width, y: y * frame.height });
  const line = lineMeasure(on(a), on(b));
  getState().edit(photo.id, (now) =>
    addRecords(now, [{ of: 'line', values: lineValues(line) }]),
  );
}

/** Turns the photo so the line lies level, or stands upright when it nearly does. */
export function levelAlong(photo: Photo, { a, b }: Ends) {
  const turned = getState().edit(photo.id, (now, others) =>
    straightenAlong(now, a, b, layerFrame(now), others),
  );
  if (turned) setLine(photo.id, null);
  else {
    toast.add({
      type: 'info',
      title: translate('It is level already'),
    });
  }
}

/** The group a mark goes in now. */
export function groupNow(photo: Pick<Photo, 'layout'>, group: string | null) {
  const counts = photo.layout?.counts ?? [];
  return counts.find(({ id }) => id === group) ?? counts.at(-1);
}

/** Counts a place (the photo's pixels) in the group in hand. */
export function countAt(photoId: string, at: XY) {
  const { group } = useMeasure.getState();
  const made = getState().edit(photoId, (now) =>
    addCounts(now, [at], groupNow(now, group)?.id),
  );
  if (made) useMeasure.setState({ group: made.group });
}

export const dropCount = (photoId: string, group: string, number: number) =>
  getState().edit(photoId, (now) => removeCount(now, group, number));

export const putCount = (
  photoId: string,
  group: string,
  number: number,
  to: XY,
) => getState().edit(photoId, (now) => moveCount(now, group, number, to));

export function newGroup(photoId: string) {
  const id = getState().edit(photoId, (now) => addCountGroup(now));
  if (id) useMeasure.setState({ group: id });
}

/** The mark nearest a place, within `reach` pixels, of the groups that show: the one in hand first. */
export function countNear(
  photo: Pick<Photo, 'layout'>,
  at: XY,
  reach: number,
): { group: string; number: number } | null {
  let best: { group: string; number: number } | null = null;
  let far = reach;
  for (const { id, visible, points } of photo.layout?.counts ?? []) {
    if (!visible) continue;
    for (const [i, point] of points.entries()) {
      const away = Math.hypot(point.x - at.x, point.y - at.y);
      if (away > far) continue;
      far = away;
      best = { group: id, number: i + 1 };
    }
  }
  return best;
}

const nothingSelected = () =>
  toast.add({ type: 'info', title: translate('Nothing is selected') });

function failed(error: unknown) {
  console.warn(error);
  toast.add({ type: 'error', title: translate('Couldn’t measure it') });
}

/** A mark on each place the selection is in, as a new group; how many. */
export async function countPlaces(photoId: string): Promise<void> {
  try {
    const { least } = useMeasure.getState();
    const measured = await measureSelected(photoId, { parts: { least } });
    if (!measured) {
      nothingSelected();
      return;
    }
    const centers = measured.parts.map(({ center }) => center);
    if (!centers.length) {
      toast.add({
        type: 'info',
        title: translate('No place is that large'),
      });
      return;
    }
    const made = getState().edit(photoId, (now) => {
      // The group in hand where it is empty; else one of their own.
      const group = groupNow(now, useMeasure.getState().group);
      if (group && !group.points.length)
        return addCounts(now, centers, group.id);
      const added = addCountGroup(now);
      const layout = added?.layout;
      return (
        (layout &&
          ({
            ...addCounts({ ...now, layout }, centers, added.result),
            label: 'Count places',
          } as ReturnType<typeof addCounts>)) ??
        null
      );
    });
    if (made) useMeasure.setState({ group: made.group });
  } catch (error) {
    failed(error);
  }
}

/** Keeps what is selected in the record: all of it, or a line for each place. */
export async function recordArea(photoId: string, each: boolean) {
  try {
    const { least } = useMeasure.getState();
    const lines = await recordSelection(photoId, {
      parts: each ? { least } : null,
    });
    if (lines === null) nothingSelected();
  } catch (error) {
    failed(error);
  }
}

export const recordCounts = (photoId: string) =>
  getState().edit(photoId, (now) => addRecords(now, countsMeasured(now)));

/** A picture's side of the screen: its pixels to one of the screen. */
export const pixelsOfScreen = (picture: Element, frame: Size) =>
  frame.width / picture.getBoundingClientRect().width;
