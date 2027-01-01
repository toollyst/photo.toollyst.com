import {
  getLayerSpec,
  type LayerData,
  mapPath,
  markPath,
  type PathData,
  placedPath,
  placementOutline,
  type Size,
} from '@photo/engine';

import { type PictureAspect, placedItem, shownPoint } from '../canvas/layout';
import type { PhotoDocument, Step } from '../document';
import { isStepOn, zoneSpans } from '../read';
import { stepLayers } from '../step-layers';
import { withWraps } from '../text/text-wrap';
import { outlineOf } from './paths';

/*
 * The layers as lines alone (Illustrator's Outline view): a shape's or a
 * path's own line, a text's letters, whatever its fill, its stroke and its
 * effects; a picture as its box, crossed. Pure.
 */

type Corner = readonly [number, number];

export type LayerLines = {
  stepId: string;
  /** In the canvas's pixels. */
  path: PathData;
  /** Its box alone is known, drawn with a cross. */
  box?: true;
};

const straight = (corners: readonly Corner[], closed: boolean) => ({
  points: corners.map(([x, y]) => ({ x, y })),
  closed,
});

/** What a step draws by, with the layers that push its text aside. */
const layerOn = (photo: PhotoDocument, step: Step): LayerData | undefined =>
  withWraps(photo, step, stepLayers(step) ?? [])[0];

/** The line a kind draws by, in the canvas's pixels; null where it has none, or what it loads isn't there. */
function ownLines(
  step: Step,
  layer: LayerData,
  frame: Size,
  loaded: unknown,
): PathData | null {
  const outline = outlineOf(step, frame);
  if (outline) {
    const { box } = outline;
    const [w, h] = [box.width * frame.width, box.height * frame.height];
    const place = {
      placement: box,
      cx: (box.x + box.width / 2) * frame.width,
      cy: (box.y + box.height / 2) * frame.height,
    };
    return placedPath(
      { place, marks: [] },
      mapPath(outline.path, ({ x, y }) => ({
        x: (x - 0.5) * w,
        y: (y - 0.5) * h,
      })),
    );
  }
  const vector = getLayerSpec(layer.kind)?.vector;
  // A fill over all of it has no edge but the canvas's.
  if (!vector || vector.covers?.(layer.props)) return null;
  if (vector.load && !loaded) return null;
  const drawing = vector.draw(layer.props, frame, loaded);
  const marks = drawing.marks.filter((mark) => !mark.painted);
  // A stroke laid on the same line, and its shadow, are that line once more.
  const filled = marks.filter((mark) => mark.fill.type !== 'none');
  return (filled.length ? filled : marks).flatMap((mark) =>
    placedPath(drawing, markPath(mark)),
  );
}

const crossed = (corners: readonly Corner[]): PathData => [
  straight(corners, true),
  straight([corners[0], corners[2]], false),
  straight([corners[1], corners[3]], false),
];

/** What a kind loads to draw its lines (a text's letters, from its font), by the step's id. */
export type LoadedLines = ReadonlyMap<string, unknown>;

/** The steps whose lines load, and how. */
export const linesToLoad = (
  photo: PhotoDocument,
  frame: Size,
): { step: Step; load: () => Promise<unknown> }[] =>
  photo.steps.flatMap((step) => {
    if (!isStepOn(photo, step)) return [];
    const layer = layerOn(photo, step);
    const vector = layer && getLayerSpec(layer.kind)?.vector;
    const load = vector?.load;
    return layer && load && (vector.can?.(layer.props) ?? true)
      ? [{ step, load: () => load(layer.props, frame) }]
      : [];
  });

/** Every layer that shows, as lines, from the bottom up. */
export function layerLines(
  photo: PhotoDocument,
  frame: Size,
  loaded: LoadedLines = new Map(),
  pictureAspect?: PictureAspect,
): LayerLines[] {
  const [start, end] = zoneSpans(photo).layer;
  return photo.steps.slice(start, end).flatMap((step): LayerLines[] => {
    const layer = isStepOn(photo, step) && layerOn(photo, step);
    if (!layer) return [];
    const own = ownLines(step, layer, frame, loaded.get(step.id));
    if (own) {
      const through = shownPoint(photo, step, frame);
      const path = through
        ? mapPath(own, ({ x, y }) => {
            const [px, py] = through([x, y]);
            return { x: px, y: py };
          })
        : own;
      return path.length ? [{ stepId: step.id, path }] : [];
    }
    const item = placedItem(photo, step, frame, pictureAspect);
    return item
      ? [
          {
            stepId: step.id,
            path: crossed(placementOutline(item.box, frame, 1)),
            box: true,
          },
        ]
      : [];
  });
}
