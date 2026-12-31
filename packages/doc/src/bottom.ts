import type { LevelCounts } from '@photo/engine';
import { withoutSizing } from './canvas/image-size';
import type { PhotoDocument } from './document';
import type { PhotoPorts } from './flows';
import { isStepOn } from './read';

/*
 * Whether there is a photo at the bottom of a document: not on a new
 * canvas, nor in a drawing or a Photoshop file opened, whose picture is one
 * color. The photo's own light and color are set on that bottom, so with
 * none there, a place pressed says nothing of them.
 */

/** The canvas steps that put other photos on the bottom. */
const PICTURES: readonly string[] = ['layer:collage', 'layer:panorama'];

/** Whether other photos make the photo's bottom, whatever it was opened as. */
export const holdsPhotos = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
): boolean =>
  // Asked at every move of a slider: most photos have none at all.
  photo.steps.some((step) => PICTURES.includes(step.toolId)) &&
  withoutSizing(photo).steps.some(
    (step) => PICTURES.includes(step.toolId) && isStepOn(photo, step),
  );

const filled = (bins: Uint32Array) =>
  bins.reduce((sum, count) => sum + (count ? 1 : 0), 0);

/** Whether a picture is one color all over, or clear: no photo. */
export const isOneColor = (
  counts: Pick<LevelCounts, 'shown' | 'red' | 'green' | 'blue'>,
): boolean =>
  !counts.shown ||
  [counts.red, counts.green, counts.blue].every((bins) => filled(bins) === 1);

/** Whether there is no photo under a photo's layers. */
export const hasBlankBottom = async (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  ports: Pick<PhotoPorts, 'openedLevels'>,
): Promise<boolean> =>
  !holdsPhotos(photo) && isOneColor(await ports.openedLevels());
