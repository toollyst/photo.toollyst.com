import { hexOfRgb } from '../core/color/color-space';
import {
  clippedPicture,
  countLevels,
  keepWithin,
  meanColor,
  pickedPixels,
  squareAt,
} from '../core/color/histogram';
import { countScope, scopePicture } from '../core/color/scopes';
import type { Rect } from '../core/types';
import { reading } from './cache';
import { createCanvas } from './canvas';
import { chosenTable } from './color-table';
import { frameOf } from './frames';
import { edgesPicture } from './mask/edges-picture';
import type { CountAsk, CountReport, EdgesView, MarkedView } from './protocol';
import { reachPicture } from './reach';
import { soFarName } from './screen/so-far';
import type { PhotoState } from './state';

/*
 * Worker only. One node's picture (the source's or a step's) counted level
 * by level, and where it is lost, or a color of it reaches (`reach.ts`), as
 * a picture: what the histogram and the marks over the photo show, and an
 * agent's `sample` says. It is the picture the worker has already; nothing
 * is drawn for it. This is the whole of what another engine answers its own
 * way (`gpu/math/count.ts` counts every pixel).
 */

/** What the picture counted was made from, and whether it is a preview. */
function nameOf(photo: PhotoState, key: string, picture: ImageBitmap) {
  const preview = photo.previews.get(key);
  if (preview?.bitmap === picture) {
    return { chain: soFarName(preview.chain, preview.soFar), preview: true };
  }
  return { chain: photo.steps.get(key)?.chain ?? 'source', preview: false };
}

/** A few of the picture's own pixels. */
function ownPixels(
  picture: ImageBitmap,
  { x, y, width, height }: Rect,
): Uint8ClampedArray {
  const [, context] = createCanvas(width, height);
  context.drawImage(picture, -x, -y);
  return context.getImageData(0, 0, width, height).data;
}

/** Answers a `count`: from the preview while that is all there is, unless `whole`. */
export async function countedPicture(
  photo: PhotoState,
  { key, side, marks, scope, within, colors, table, whole = false }: CountAsk,
): Promise<CountReport> {
  const picture = await frameOf(photo, key, !whole);
  return reading([picture], async () => {
    const report: CountReport = {
      ...nameOf(photo, key, picture),
      width: picture.width,
      height: picture.height,
    };
    if (side) {
      const picked = pickedPixels(picture, side);
      if (within) keepWithin(picked.data, picked, within);
      report.levels = countLevels(picked.data);
    }
    if (scope) {
      const picked = pickedPixels(picture, scope.side);
      const counted = countScope(picked.data, picked, scope, within);
      const drawn = scopePicture(counted, scope);
      report.scope = {
        picture: await createImageBitmap(
          new ImageData(drawn, counted.width, counted.height),
        ),
        shown: counted.shown,
      };
    }
    if (colors) {
      // A smaller copy's square is as much of the picture as the photo's own.
      const size = Math.round((colors.size * picture.width) / colors.frame) | 1;
      report.colors = colors.at.map((place) => {
        const { box } = squareAt(place, size, picture);
        return meanColor(ownPixels(picture, box));
      });
    }
    if (table) {
      const all = { x: 0, y: 0, width: picture.width, height: picture.height };
      const chosen = chosenTable(picture, () => ownPixels(picture, all), table);
      report.table = chosen.table.map(hexOfRgb);
    }
    if (marks && typeof marks.view === 'object' && 'edges' in marks.view) {
      Object.assign(
        report,
        await edgesPicture(photo, key, picture, marks.view),
      );
    } else if (marks) {
      const { data, width, height } = pickedPixels(picture, marks.side);
      const view = marks.view as Exclude<MarkedView, EdgesView>;
      const drawn =
        typeof view === 'object' && 'reach' in view
          ? reachPicture(data, view)
          : clippedPicture(data, view);
      report.marks = await createImageBitmap(
        new ImageData(drawn, width, height),
      );
    }
    return report;
  });
}
