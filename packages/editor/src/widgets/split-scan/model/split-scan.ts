import { photoOfScan, scanBox, scanNames } from '@photo/doc';
import { type Placement, renderEngine, type Size } from '@photo/engine';

import {
  drawnThumbnail,
  loadWorks,
  THUMB_BOX,
  useWorksStore,
} from '../../../entities/work';
import { PhotoApart } from '../../../features/open-photo';
import { copyWork, worksWritten } from '../../../features/works';

/*
 * A scan of several photos made into one photo each, none of them opened:
 * every new work is on the scan's own file, cut to its box and straight.
 */

/** The long side a scan is looked at with: a photo's edge is found to a part of its pixel. */
const LOOK_SIDE = 1600;

/** A scan as it was taken: its picture to lay boxes on, how large it is, and the photos found on it. */
export type ScanFound = { picture: Blob; size: Size; boxes: Placement[] };

/** Looks for the photos on a scan (open or kept). Null when its file isn't there. */
export async function findOnScan(
  id: string,
  signal?: AbortSignal,
): Promise<ScanFound | null> {
  const scan = await PhotoApart.open(id);
  if (!scan) return null;
  try {
    const taken = await scan.draw(
      { steps: [], groups: {} },
      { width: LOOK_SIDE, height: LOOK_SIDE },
    );
    signal?.throwIfAborted();
    const seen = { width: taken.width, height: taken.height };
    const canvas = new OffscreenCanvas(seen.width, seen.height);
    canvas.getContext('2d')?.drawImage(taken, 0, 0);
    const [picture, found] = await Promise.all([
      canvas.convertToBlob({ type: 'image/webp', quality: 0.9 }),
      renderEngine.scannedPhotos(taken, signal),
    ]);
    return {
      picture,
      size: scan.size,
      boxes: found.map((each) => scanBox(each, seen)),
    };
  } finally {
    scan.close();
  }
}

/**
 * Makes a photo of each box of a scan, in Recent, in their order; what was
 * done to the scan is done to them, and the scan stays. Returns their ids,
 * none where a box holds nothing.
 */
export async function splitScan(
  id: string,
  boxes: readonly Placement[],
): Promise<string[]> {
  // An open one's as it is now.
  await worksWritten();
  const scan = await PhotoApart.open(id);
  if (!scan) throw new Error(`The file of photo ${id} isn’t there.`);
  try {
    const documents = boxes.flatMap(
      (box) => photoOfScan(scan.document, box, scan.size) ?? [],
    );
    const works = useWorksStore.getState().works ?? (await loadWorks());
    const own = works.find((work) => work.id === id)?.name ?? '';
    const names = scanNames(
      own,
      documents.length,
      works.map(({ name }) => name),
    );
    const made: string[] = [];
    // The last first: in Recent, the newest come first, and the first of them is the scan's first.
    for (let at = documents.length - 1; at >= 0; at--) {
      const document = documents[at];
      const thumb = await drawnThumbnail(await scan.draw(document, THUMB_BOX));
      made.unshift(await copyWork(id, { name: names[at], document, thumb }));
    }
    return made;
  } finally {
    scan.close();
  }
}
