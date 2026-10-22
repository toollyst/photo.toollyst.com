import type { FlowProblem, GenerateJob, GenerateMade } from '@photo/doc';
import {
  generationRegion,
  maskBounds,
  matchToSurround,
  type PixelBox,
  workingSize,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { translate } from '../../../shared/i18n';
import { generatorKeepLabel, keptNativeModel } from '../../../shared/models';
import { imageGenerator } from '../../../shared/platform';
import { openSettings } from '../../../shared/settings';
import { addAsset } from '../model/assets';
import { usePhotoStore } from '../model/store';
import { areaPixels } from './ports';
import { renderDocument } from './render-steps';

/*
 * Generative Fill's window side: the picture shown to the device's model
 * (what is under, around where the selection is, at the size the model
 * works at), what it made brought to the color around it, and each
 * variation kept as an asset of that part. The model runs in the app's
 * generator (the desktop app), never in the window.
 */

let made = 0;

/** What it made, as it goes: steps done of all of them, by photo. */
export type GenerateProgress = (done: number, total: number) => void;

const canvasOf = (width: number, height: number) => {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This device can’t draw a canvas.');
  return { canvas, context };
};

/** Part of a picture at a size, as RGBA. */
async function partOf(
  picture: ImageBitmap,
  box: PixelBox,
  width: number,
  height: number,
) {
  const { context } = canvasOf(width, height);
  context.drawImage(
    picture,
    box.x,
    box.y,
    box.width,
    box.height,
    0,
    0,
    width,
    height,
  );
  return context.getImageData(0, 0, width, height);
}

const png = async (data: ImageData) => {
  const { canvas, context } = canvasOf(data.width, data.height);
  context.putImageData(data, 0, 0);
  return canvas.convertToBlob({ type: 'image/png' });
};

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

/**
 * Reference Image: each open photo given as it is now, at the size the
 * model works at, as a PNG. Throws for one that is not open.
 */
async function referencePictures(
  ids: readonly string[],
): Promise<Uint8Array[]> {
  const pictures: Uint8Array[] = [];
  for (const id of ids) {
    const photo = usePhotoStore.getState().photos[id];
    if (!photo) throw new Error(`There is no photo ${id} to follow.`);
    await usePhotoStore.getState().computePhoto(id);
    made += 1;
    const picture = await createImageBitmap(
      await renderDocument(`generate:${made}`, photo.source.blob, photo),
    );
    try {
      const whole = { width: picture.width, height: picture.height };
      const size = workingSize(whole);
      const data = await partOf(
        picture,
        { x: 0, y: 0, ...whole },
        size.width,
        size.height,
      );
      pictures.push(await bytesOf(await png(data)));
    } finally {
      picture.close();
    }
  }
  return pictures;
}

let told = false;

/**
 * Once a session, after a picture: the generator stays ready (the next
 * picture starts at once), other programs on this computer can reach it
 * while it is, and where to stop it or change how long.
 */
async function tellItStaysReady() {
  if (told) return;
  const state = await imageGenerator()
    ?.status()
    .catch(() => null);
  if (!state?.running) return;
  told = true;
  toast.add({
    type: 'info',
    title: translate('The generator stays ready for {time}', {
      time: translate(generatorKeepLabel(state.keepMs)),
    }),
    description: translate(
      'Other programs on this computer can reach it while it is ready.',
    ),
    timeout: 10_000,
    actionProps: {
      children: translate('Settings'),
      onClick: () => openSettings('device'),
    },
  });
}

/** The window's `generate` port for a photo (doc's GenerateJob). */
export async function generateForPhoto(
  photoId: string,
  job: GenerateJob,
  onProgress?: GenerateProgress,
  signal?: AbortSignal,
): Promise<GenerateMade | FlowProblem> {
  const generator = imageGenerator();
  if (!generator) return { problem: 'no-generator' };
  const model = await keptNativeModel('generate');
  if (!model) return { problem: 'no-model' };
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  await usePhotoStore.getState().computePhoto(photoId);
  const references = await referencePictures(job.references ?? []);
  made += 1;
  const picture = await createImageBitmap(
    await renderDocument(`generate:${made}`, photo.source.blob, job.under),
  );
  try {
    const frame = { width: picture.width, height: picture.height };
    // Where: the selection drawn as a mask over the picture.
    const mask = job.mask
      ? await areaPixels(photoId, job.mask).then((report) =>
          report ? createImageBitmap(report.blob) : null,
        )
      : null;
    try {
      if (job.mask && !mask) return { problem: 'nothing' };
      let box: PixelBox;
      let size: { width: number; height: number };
      if (job.box) {
        box = {
          x: Math.round(job.box.x * frame.width),
          y: Math.round(job.box.y * frame.height),
          width: Math.max(1, Math.round(job.box.width * frame.width)),
          height: Math.max(1, Math.round(job.box.height * frame.height)),
        };
        size = workingSize(box);
      } else if (mask) {
        // The mask over the picture, at the picture's size.
        const { context } = canvasOf(frame.width, frame.height);
        context.drawImage(mask, 0, 0, frame.width, frame.height);
        const bounds = maskBounds(
          context.getImageData(0, 0, frame.width, frame.height).data,
          frame.width,
          frame.height,
        );
        if (!bounds) return { problem: 'nothing' };
        ({ box, ...size } = generationRegion(bounds, frame));
      } else {
        box = { x: 0, y: 0, ...frame };
        size = workingSize(frame);
      }
      const shown = await partOf(picture, box, size.width, size.height);
      const where = mask
        ? await (async () => {
            // The mask's scale to the picture's.
            const sx = mask.width / frame.width;
            const sy = mask.height / frame.height;
            return partOf(
              mask,
              {
                x: box.x * sx,
                y: box.y * sy,
                width: box.width * sx,
                height: box.height * sy,
              },
              size.width,
              size.height,
            );
          })()
        : null;
      // The mask as the model takes it: white where to make something.
      const alpha = where
        ? Uint8ClampedArray.from(
            { length: size.width * size.height },
            (_, i) => where.data[i * 4 + 3],
          )
        : null;
      const maskPng = where
        ? await png(
            new ImageData(
              Uint8ClampedArray.from(
                { length: size.width * size.height * 4 },
                (_, i) =>
                  (i & 3) === 3 ? 255 : (alpha as Uint8ClampedArray)[i >> 2],
              ),
              size.width,
              size.height,
            ),
          )
        : null;
      const pictures = await generator.generate(
        {
          model,
          prompt: job.prompt,
          width: size.width,
          height: size.height,
          ...(where
            ? {
                image: await bytesOf(await png(shown)),
                mask: await bytesOf(maskPng as Blob),
              }
            : {}),
          ...(references.length ? { references } : {}),
          seed: job.seed,
          count: job.count,
        },
        onProgress,
        signal,
      );
      void tellItStaysReady();
      const variants: string[] = [];
      for (const each of pictures) {
        const bitmap = await createImageBitmap(
          new Blob([each as Uint8Array<ArrayBuffer>], { type: 'image/png' }),
        );
        const data = await partOf(
          bitmap,
          { x: 0, y: 0, width: bitmap.width, height: bitmap.height },
          size.width,
          size.height,
        );
        bitmap.close();
        // Where it was to stay the same, it says how the model's light and
        // color drifted: taken off everywhere.
        if (alpha) {
          matchToSurround(
            data.data,
            shown.data,
            alpha,
            size.width,
            size.height,
          );
        }
        variants.push(addAsset(await png(data)));
      }
      return {
        box: {
          x: box.x / frame.width,
          y: box.y / frame.height,
          width: box.width / frame.width,
          height: box.height / frame.height,
        },
        variants,
      };
    } finally {
      mask?.close();
    }
  } finally {
    picture.close();
  }
}
