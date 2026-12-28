import type { PhotoLooks } from '@photo/editor';
import type { Size } from '@photo/engine';

import { useLook } from '../../../shared/model/look';
import {
  type Placed,
  type Point,
  placed,
  stepped,
  zoomedAt,
} from '../lib/view';

/*
 * What is on the screen while photos are looked at, for what moves it: the
 * keys, the pointer and the bar all zoom the same way.
 */

export type OnScreen = {
  looks: PhotoLooks;
  ratio: number;
  /** Each photo shown: its place's size, and the photo's own. */
  photos: ReadonlyMap<string, { place: Size; photo: Size }>;
};

export const screen: { now: OnScreen | null } = { now: null };

const NO_OFF = { x: 0, y: 0 };

/** Where a photo shown is in its place now. */
export function placedNow(
  id: string,
): (Placed & { place: Size; photo: Size }) | null {
  const of = screen.now?.photos.get(id);
  if (!of || !screen.now) return null;
  const { zoom, off } = useLook.getState();
  return {
    ...of,
    ...placed(of.photo, of.place, screen.now.ratio, zoom, off[id]),
  };
}

/** Looks as closely as `scale` (null: whole) at a point of a photo's place, its middle when none is said. */
export function zoomTo(scale: number | null, at?: Point, of?: string) {
  const { set, off } = useLook.getState();
  if (!set || !screen.now) return;
  if (scale === null) {
    useLook.setState({ zoom: null });
    return;
  }
  const id = of ?? set.at;
  const now = placedNow(id);
  if (!now) return;
  const { place, photo } = now;
  const middle = { x: place.width / 2, y: place.height / 2 };
  useLook.setState({
    zoom: zoomedAt(
      at ?? middle,
      scale,
      now,
      photo,
      place,
      screen.now.ratio,
      off[id] ?? NO_OFF,
    ),
  });
}

/** Where was last looked closely at: there again. */
let last: Point | null = null;

/** Whole, or each of the photo's pixels on one of the screen's. */
export function toggleZoom(at?: Point, of?: string) {
  const { set, zoom, off } = useLook.getState();
  if (!set) return;
  if (zoom) {
    last = { x: zoom.x, y: zoom.y };
    zoomTo(null);
    return;
  }
  const now = placedNow(of ?? set.at);
  if (!now) return;
  // One smaller than its place is there whole at 100 %: closer than that, then.
  const scale = now.scale >= 1 ? 2 ** Math.ceil(Math.log2(now.scale) + 0.5) : 1;
  zoomTo(scale, at, of);
  if (!at && last) lookAtShare(last, off[set.at]);
}

/** A step closer or farther. */
export function zoomBy(closer: boolean) {
  const { set } = useLook.getState();
  const now = set && placedNow(set.at);
  if (!now || !screen.now) return;
  const whole = Math.min(
    (now.place.width * screen.now.ratio) / now.photo.width,
    (now.place.height * screen.now.ratio) / now.photo.height,
  );
  zoomTo(stepped(now.scale, closer, whole));
}

/** Puts a place of the photo (in shares) in the middle, as closely as it is looked at, or at 100 %. */
export function lookAtShare(share: Point, off: Point = NO_OFF) {
  const { set, zoom } = useLook.getState();
  if (!set) return;
  if (!zoom) zoomTo(1);
  const now = useLook.getState().zoom;
  if (now) {
    useLook.setState({
      zoom: { ...now, x: share.x - off.x, y: share.y - off.y },
    });
  }
}

/** Forgets where was looked: another run of photos starts. */
export const forgetScreen = () => {
  last = null;
  screen.now = null;
};
