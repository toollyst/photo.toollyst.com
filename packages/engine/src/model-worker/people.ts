import { FULL_RECT } from '../core/geometry';
import { gridOverPicture, modelView } from '../core/model-view';
import { modelById } from '../models/catalog';
import { type PeopleFound, personPoints } from '../selection/people';
import { faceLandmarks, type Segmenter, visionTasks } from './faces';
import { modelFiles } from './files';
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

let segmenter: Promise<Segmenter> | null = null;

async function load(runtime: FaceRuntime): Promise<Segmenter> {
  const [{ vision, fileset }, { model, files }] = await Promise.all([
    visionTasks(runtime),
    modelFiles('people'),
  ]);
  if (modelById(model)?.runner !== 'mediapipe-image-segmenter') {
    throw new Error(`${model} is not run here.`);
  }
  return vision.ImageSegmenter.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: files[0], delegate: 'CPU' },
    runningMode: 'IMAGE',
    outputCategoryMask: false,
    outputConfidenceMasks: true,
  });
}

/**
 * The people in a picture (`PeopleFound`): the segmentation of a copy at
 * most SEGMENT_SIDE across (of a view widened round a long picture, kept
 * over the picture alone), and the points of each face in the picture.
 */
export async function findPeople(
  image: ImageBitmap,
  runtime: FaceRuntime,
): Promise<PeopleFound> {
  segmenter ??= load(runtime).catch((error: unknown) => {
    segmenter = null;
    throw error;
  });
  const model = await segmenter;
  const view = modelView(FULL_RECT, image, { stretch: STRETCH });
  const seenWidth = view.width * image.width;
  const seenHeight = view.height * image.height;
  const scale = Math.min(1, SEGMENT_SIDE / Math.max(seenWidth, seenHeight));
  const copy = new OffscreenCanvas(
    Math.max(1, Math.round(seenWidth * scale)),
    Math.max(1, Math.round(seenHeight * scale)),
  );
  copy
    .getContext('2d')
    ?.drawImage(
      image,
      (-view.x / view.width) * copy.width,
      (-view.y / view.height) * copy.height,
      copy.width / view.width,
      copy.height / view.height,
    );
  const result = model.segment(copy);
  try {
    const masks = result.confidenceMasks ?? [];
    if (masks.length < CLASSES) throw new Error('No people were looked for.');
    const { width, height } = masks[0];
    const classes = new Float32Array(CLASSES * width * height);
    masks.slice(0, CLASSES).forEach((mask, i) => {
      classes.set(mask.getAsFloat32Array(), i * width * height);
    });
    const faces = (await faceLandmarks(image, runtime)).map(personPoints);
    const over = gridOverPicture(classes, CLASSES, width, height, view);
    return {
      width: over.width,
      height: over.height,
      classes: over.data,
      faces,
    };
  } finally {
    result.close();
    copy.width = 0;
  }
}

/** Lets the people model go: it was removed or updated. */
export function forgetPeople() {
  segmenter = null;
}
