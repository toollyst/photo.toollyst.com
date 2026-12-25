import { clippedPicture, countLevels, pickedPixels } from '../core/histogram';
import { reading } from './cache';
import { edgesPicture } from './edges-picture';
import { frameOf } from './frames';
import type { CountAsk, CountReport, EdgesView, MarkedView } from './protocol';
import { reachPicture } from './reach';
import { soFarName } from './so-far';
import type { PhotoState } from './state';

/*
 * Worker only. One node's picture (the source's or a step's) counted level
 * by level, and where it is lost, or a color of it reaches (`reach.ts`), as
 * a picture: what the histogram and the marks over the photo show, and an
 * agent's `sample` says. It is the picture the worker has already; nothing
 * is drawn for it. This is the whole of what another engine answers its own
 * way (`gpu/count.ts` counts every pixel).
 */

/** What the picture counted was made from, and whether it is a preview. */
function nameOf(photo: PhotoState, key: string, picture: ImageBitmap) {
  const preview = photo.previews.get(key);
  if (preview?.bitmap === picture) {
    return { chain: soFarName(preview.chain, preview.soFar), preview: true };
  }
  return { chain: photo.steps.get(key)?.chain ?? 'source', preview: false };
}

/** Answers a `count`: from the preview while that is all there is, unless `whole`. */
export async function countedPicture(
  photo: PhotoState,
  { key, side, marks, whole = false }: CountAsk,
): Promise<CountReport> {
  const picture = await frameOf(photo, key, !whole);
  return reading([picture], async () => {
    const report: CountReport = {
      ...nameOf(photo, key, picture),
      width: picture.width,
      height: picture.height,
    };
    if (side) report.levels = countLevels(pickedPixels(picture, side).data);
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
