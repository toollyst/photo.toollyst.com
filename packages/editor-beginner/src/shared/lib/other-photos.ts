import { isStepOn, type PhotoDocument, withoutSizing } from '@photo/doc';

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
