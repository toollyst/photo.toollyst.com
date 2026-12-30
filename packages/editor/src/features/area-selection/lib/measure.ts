import {
  addRecords,
  areaValues,
  type Measured,
  measuredInUnits,
  partValues,
  zoneSpans,
} from '@photo/doc';
import {
  type AreaMeasure,
  type AreaMeasured,
  renderEngine,
} from '@photo/engine';

import { usePhotoStore } from '../../../entities/photo';
import { pixelFileData } from '../../../shared/lib/pixel-file';
import { selectionMask } from './area';

/**
 * What is selected, measured in the picture's pixels: all of it, and with
 * `parts` each place it is in on its own (none under `least` pixels). The
 * gray values are of the picture as it shows, before export settings. Null
 * when nothing is selected. Worked out off the window.
 */
export async function measureSelected(
  photoId: string,
  { parts = null }: { parts?: { least: number } | null } = {},
): Promise<AreaMeasured | null> {
  // The mask waits for the photo to be calculated, so its picture is there.
  const report = await selectionMask(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!report || !photo) return null;
  const { width, height, data } = await pixelFileData(report.blob);
  const last = photo.steps[zoneSpans(photo).layer[1] - 1];
  const picture = await renderEngine.frame(photoId, last?.id ?? 'source', {
    maxSide: Math.max(width, height),
  });
  const made = await renderEngine.measure({
    width,
    height,
    mask: data,
    picture,
    parts,
  });
  return made.whole ? made : null;
}

/**
 * Photoshop's Analysis › Record Measurements for the selection: its
 * area, perimeter, circularity, bounds and the gray values of the
 * picture inside it, in the document's units. Null when nothing is selected.
 */
export async function measureSelection(
  photoId: string,
): Promise<(AreaMeasure & { unit: string }) | null> {
  const measured = await measureSelected(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  return measured?.whole && photo
    ? measuredInUnits(photo, measured.whole)
    : null;
}

/** Keeps what is measured of the selection in the photo's record, all of it or each place it is in: how many lines, null when nothing is selected. */
export async function recordSelection(
  photoId: string,
  { parts = null }: { parts?: { least: number } | null } = {},
): Promise<number | null> {
  const measured = await measureSelected(photoId, { parts });
  if (!measured?.whole) return null;
  const lines: Measured[] = parts
    ? measured.parts.map((part) => ({ of: 'part', values: partValues(part) }))
    : [{ of: 'area', values: areaValues(measured.whole) }];
  usePhotoStore.getState().edit(photoId, (now) => addRecords(now, lines));
  return lines.length;
}
