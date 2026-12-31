import {
  type GeoPoint,
  geotagItems,
  type LibraryItem,
  mapOf,
  readTrack,
  trackClock,
} from '@photo/doc';
import { shortenMiddle, translate, useWorksStore } from '@photo/editor';
import { toast } from '@photo/ui/components/toast';

import { type MapTrack, useMap, viewMap } from '../../../shared/model/map';
import { say, sayEach } from '../../../shared/model/say';

/** Puts photos somewhere, with Undo. */
export function placePhotos(ids: readonly string[], location: GeoPoint) {
  if (!ids.length) return;
  useMap.setState({ placing: false });
  void say(
    ids,
    { location },
    ids.length === 1
      ? translate('1 photo is placed')
      : translate('{count} photos are placed', { count: ids.length }),
  );
}

/** How far ahead of UTC this device's clock is at a time, in minutes. */
const clockHere = (at: number) => -new Date(at).getTimezoneOffset();

/** Shows tracklogs on the map, the photos where they would go. False when none says where it was when. */
export async function showTrack(files: readonly File[]): Promise<boolean> {
  const { track } = useMap.getState();
  const read = await Promise.all(
    files.map(async (file) => ({
      name: file.name,
      points: readTrack(await file.text()),
    })),
  );
  const timed = read.filter(({ points }) => points.length);
  const none = read.find(({ points }) => !points.length);
  if (none) {
    toast.add({
      type: 'error',
      title: translate('Couldn’t read {name}', {
        name: shortenMiddle(none.name),
      }),
      description: translate('It has no points with a time on them.'),
    });
  }
  if (!timed.length) return false;
  // Another day's goes with the one shown already.
  const points = [
    ...(track?.points ?? []),
    ...timed.flatMap((each) => each.points),
  ].sort((a, b) => a.at - b.at);
  const works = useWorksStore.getState().works ?? [];
  useMap.setState({
    track: {
      names: [...(track?.names ?? []), ...timed.map(({ name }) => name)],
      points,
      clock: track?.clock ?? trackClock(works, points, clockHere(points[0].at)),
      replace: track?.replace ?? false,
    },
    saving: null,
    placing: false,
  });
  const view = mapOf(
    timed.flatMap((each) => each.points),
    useMap.getState().size,
  );
  if (view) viewMap(view);
  return true;
}

/** Where a track puts these photos. */
export const onTrack = (items: readonly LibraryItem[], track: MapTrack) =>
  geotagItems(items, track.points, track.clock, track.replace);

/** Places photos by the track, and puts it away. */
export function placeByTrack(placed: ReadonlyMap<string, GeoPoint>) {
  void sayEach(
    new Map([...placed].map(([id, location]) => [id, { location }])),
    placed.size === 1
      ? translate('1 photo is placed')
      : translate('{count} photos are placed', { count: placed.size }),
  );
  useMap.setState({ track: null });
}
