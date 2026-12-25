import { edgeKept, mapSelection } from '@photo/doc';
import {
  type Affine,
  type Area,
  areaMatrixShares,
  invertAffine,
  multiplyAffine,
  type Rect,
} from '@photo/engine';

import { layerFrame, usePhotoStore } from '../../../entities/photo';

/*
 * A selection moved, scaled and turned by hand (Select › Transform
 * Selection), its edge and not what is in it: it knows what it was before
 * the first of it and the one map since, so an outline's points are rounded
 * once however many times it was. By the area itself, so what Undo brings
 * back has its own. In the picture's pixels.
 */

const IDENTITY: Affine = [1, 0, 0, 1, 0, 0];

const shaped = new WeakMap<Area, { from: Area; map: Affine }>();

/** What an area was before a hand shaped it, and the map since. */
const shapeOf = (area: Area) =>
  shaped.get(area) ?? { from: area, map: IDENTITY };

/** The map between two selections when nothing but a hand's shaping is; null when more is. */
export function shapeBetween(then: Area, now: Area): Affine | null {
  const [a, b] = [shaped.get(then), shaped.get(now)];
  const from = a?.from ?? then;
  if (from !== (b?.from ?? now)) return null;
  const back = invertAffine(a?.map ?? IDENTITY);
  return back && multiplyAffine(b?.map ?? IDENTITY, back);
}

/** A box turned about its middle, in the picture's pixels: what is dragged by its corners. */
export type TurnedBox = Rect & {
  /** Degrees, clockwise. */
  angle: number;
};

let boxes = new WeakMap<Area, TurnedBox>();

/** Each selection has only its own box again: what moves them was put down. */
export const forgetBoxes = () => {
  boxes = new WeakMap();
};

/** The box a hand left a selection in, turned as it was; undefined when it has only its own. */
export const boxOf = (area: Area): TurnedBox | undefined => boxes.get(area);

/** The map of a box's own unit square to where it is. */
const placed = ({ x, y, width, height, angle }: TurnedBox): Affine => {
  const turn = (angle * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const [cx, cy] = [x + width / 2, y + height / 2];
  return [
    cos * width,
    sin * width,
    -sin * height,
    cos * height,
    cx - (cos * width - sin * height) / 2,
    cy - (sin * width + cos * height) / 2,
  ];
};

/** What puts a selection from one box in another. */
export function mapBetween(from: TurnedBox, to: TurnedBox): Affine {
  const back = invertAffine(placed(from));
  return back ? multiplyAffine(placed(to), back) : IDENTITY;
}

/** Counts what a hand shapes, for undos of their own. */
let times = 0;

/**
 * Puts the selection through a map of the picture's pixels, from `from` (a
 * drag counts from where it began) or as it is: one undo. The area it is
 * then; null when nothing changed.
 */
export function shapeSelection(
  photoId: string,
  map: Affine,
  {
    from,
    keep,
    box,
  }: {
    from?: Area;
    /** Names a run of small ones (an arrow held): all of it is one undo. */
    keep?: string;
    /** The box it is in then. */
    box?: TurnedBox;
  } = {},
): Area | null {
  const store = usePhotoStore.getState();
  const photo = store.photos[photoId];
  const start = from ?? photo?.area;
  if (!photo?.area || !start) return null;
  const at = shapeOf(start);
  const to = multiplyAffine(map, at.map);
  times += 1;
  store.edit(photoId, (now) => {
    const edit = mapSelection(
      now,
      at.from,
      areaMatrixShares(to, layerFrame(photo)),
    );
    return edit && { ...edit, key: `area:shape:${keep ?? times}` };
  });
  const area = usePhotoStore.getState().photos[photoId]?.area;
  if (!area || area === photo.area) return null;
  shaped.set(area, { from: at.from, map: to });
  if (box) boxes.set(area, box);
  return area;
}

/** Puts the box round the selection where another is: its size and place typed. */
export function placeSelection(photoId: string, box: Rect, to: Rect) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo?.area) return;
  // How far its edge is moved stays as many pixels: what is scaled is under it.
  const { width, height } = layerFrame(photo);
  const move =
    ((edgeKept(photo.area)?.move ?? 0) * Math.min(width, height)) / 100;
  const along = (
    from: number,
    long: number,
    then: number,
    longer: number,
  ): [by: number, to: number] => {
    const [was, is] = [long - 2 * move, longer - 2 * move];
    const by = was > 0 && is > 0 ? is / was : longer / long;
    const edge = was > 0 && is > 0 ? move : 0;
    return [by, then + edge - (from + edge) * by];
  };
  const [a, e] = along(box.x, box.width, to.x, to.width);
  const [d, f] = along(box.y, box.height, to.y, to.height);
  const map: Affine = [a, 0, 0, d, e, f];
  // Turned, its box goes along as long as it is one still.
  const turned = boxes.get(photo.area);
  const then =
    turned && Math.abs(a - d) < 1e-6
      ? {
          ...turned,
          x: turned.x * a + e,
          y: turned.y * d + f,
          width: turned.width * a,
          height: turned.height * d,
        }
      : undefined;
  shapeSelection(photoId, map, { box: then });
}
