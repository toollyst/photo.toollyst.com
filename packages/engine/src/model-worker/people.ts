import { gridOverPicture, modelView } from '../core/model-view';
import { FULL_RECT } from '../core/place/geometry';
import { type PeopleFound, personPoints } from '../selection/people';
import { faceLandmarks, type Segmenter, withTask } from './faces';
import type { FaceRuntime } from './protocol';

/*
 * Model worker only. What Select People looks at: MediaPipe's multiclass
 * person segmentation (background, hair, body skin, face skin, clothes,
 * other things worn) and the face landmarker's points, both on the CPU, so
 * every device finds the same. The runtime comes from the CDN, the models
 * from this device's models.
 */

/** The long side of the copy segmented; the grid it gives is that size. */
const SEGMENT_SIDE = 512;
/**
 * The most the model's square input may stretch the copy: a long picture
 * is segmented in a view widened round it (`modelView`), never squeezed
 * into a strip, whatever the runner does to fit its input.
 */
const STRETCH = 2;
/** Planes the segmentation gives (`PEOPLE_CLASSES`). */
const CLASSES = 6;

/**
 * The people in a picture (`PeopleFound`): the segmentation of a copy at
 * most SEGMENT_SIDE across (of a view widened round a long picture, kept
 * over the picture alone), and the points of each face in the picture.
 */
export async function findPeople(
  image: ImageBitmap,
  runtime: FaceRuntime,
): Promise<PeopleFound> {
  const view = modelView(FULL_RECT, image, { stretch: STRETCH });
  const seenWidth = view.width * image.width;
  const seenHeight = view.height * image.height;
  const scale = Math.min(1, SEGMENT_SIDE / Math.max(seenWidth, seenHeight));
  const copy = new OffscreenCanvas(
    Math.max(1, Math.round(seenWidth * scale)),
    Math.max(1, Math.round(seenHeight * scale)),
  );
  try {
    copy
      .getContext('2d')
      ?.drawImage(
        image,
        (-view.x / view.width) * copy.width,
        (-view.y / view.height) * copy.height,
        copy.width / view.width,
        copy.height / view.height,
      );
    const { classes, width, height } = await withTask(
      'people',
      'mediapipe-image-segmenter',
      runtime,
      (vision, fileset, model): Promise<Segmenter> =>
        vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetBuffer: model, delegate: 'CPU' },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        }),
      (model) => {
        const result = model.segment(copy);
        try {
          const masks = result.confidenceMasks ?? [];
          if (masks.length < CLASSES) {
            throw new Error('No people were looked for.');
          }
          const { width, height } = masks[0];
          const classes = new Float32Array(CLASSES * width * height);
          masks.slice(0, CLASSES).forEach((mask, i) => {
            classes.set(mask.getAsFloat32Array(), i * width * height);
          });
          return { classes, width, height };
        } finally {
          result.close();
        }
      },
    );
    const faces = (await faceLandmarks(image, runtime)).map(personPoints);
    const over = gridOverPicture(classes, CLASSES, width, height, view);
    return {
      width: over.width,
      height: over.height,
      classes: over.data,
      faces,
    };
  } finally {
    copy.width = 0;
  }
}
