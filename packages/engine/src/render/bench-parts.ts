import { isDistorted, pictureMap } from '../core/placement';
import type { Placement, Rect } from '../core/types';
import {
  bytesOf,
  fadeMask,
  layerOf,
  pictureOf,
  shownApart,
} from './bench-pictures';
import { knockedOut, mixedInto } from './blend';
import { exactFaded, exactMapped } from './exact';
import { knockedOutPicture, mixedPictures } from './gpu/blend';
import { gpuDevice } from './gpu/device';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfBitmap,
} from './gpu/picture';
import { meshOf, partOfPicture, placedPicture } from './gpu/resample';
import { drawPlaced, partOf } from './placed';

/*
 * Worker only. The GPU parts a layer's masking and mixing need, each
 * compared with the exact result worked out in floats from the same
 * pictures (`exact.ts`) and, for information, the 8-bit part's distance
 * from it: `bench.ts`'s `parityPart` runs them (docs/high-bit-pipeline.md
 * G3). Each returns its cases' largest differences in levels of 255:
 * `gpu …` the GPU part's, `8-bit …` the 8-bit part's.
 */

type Pictures = Record<string, ImageBitmap>;

/** An opaque photo and a see-through layer, `width` × `height`. */
function picturesOf(width: number, height: number): Pictures {
  return {
    opaque: pictureOf(width, height),
    'see-through': layerOf(width, height),
  };
}

/** Pictures on the GPU, with their floats exactly as the GPU holds them. */
async function uploaded(device: GPUDevice, pictures: Pictures) {
  const out: Record<string, { picture: Picture; floats: Float32Array }> = {};
  for (const [name, bitmap] of Object.entries(pictures)) {
    const picture = pictureOfBitmap(device, bitmap);
    out[name] = { picture, floats: await floatsOf(device, picture) };
  }
  return out;
}

/** Lets the made-up pictures go (the photo is kept for the next run). */
function release(device: GPUDevice, pictures: Pictures, gpu: object) {
  pictures['see-through'].close();
  for (const { picture } of Object.values(gpu) as { picture: Picture }[]) {
    closePicture(device, picture);
  }
}

/** Placements a smart object or a Pixels layer may have, by name. */
function placementsOf(): Record<string, Placement> {
  const box = { x: 0.1, y: 0.15, width: 0.7, height: 0.6, rotation: 0 };
  return {
    turned: { ...box, rotation: 17 },
    enlarged: {
      ...box,
      x: -0.2,
      y: -0.3,
      width: 1.6,
      height: 1.7,
      rotation: 9,
    },
    shrunk: { ...box, width: 0.3, height: 0.25, rotation: -32, skewX: 10 },
    'flipped slanted': { ...box, rotation: 5, flipX: true, skewY: 12 },
    perspective: { ...box, corners: [0.1, 0, 0.9, 0.2, 1, 1, 0, 0.8] },
    'small perspective': {
      ...box,
      width: 0.25,
      height: 0.2,
      corners: [0, 0, 1, 0.3, 0.8, 0.7, 0.1, 1],
    },
    warp: {
      ...box,
      warp: {
        columns: 3,
        rows: 3,
        points: [
          0, 0, 0.5, 0.1, 1, 0, 0.1, 0.5, 0.5, 0.6, 0.9, 0.5, 0, 1, 0.5, 0.9, 1,
          1,
        ],
      },
    },
  };
}

/**
 * Placing a picture (`placedPicture`, `partOfPicture`) against drawing it
 * through the same mesh in floats: moved, turned, enlarged (bicubic),
 * shrunk (its halves), slanted and flipped, bent by perspective and a
 * warp, and parts of it, on an opaque photo and a see-through layer. As
 * they show (colors times alpha). The 8-bit side draws with the canvas
 * (its own smoothing) and shrinks a picture much larger than it lands
 * before bending it, so it is only reported.
 */
export async function parityPlacement(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  const pictures = picturesOf(width, height);
  const gpu = await uploaded(device, pictures);
  const image = {
    width: Math.round(width * 1.2),
    height: Math.round(height * 1.15),
  };
  try {
    for (const [name, { picture, floats }] of Object.entries(gpu)) {
      for (const [how, placement] of Object.entries(placementsOf())) {
        const distorted = isDistorted(placement);
        const mesh = meshOf(
          pictureMap(placement, image),
          image,
          distorted ? (placement.warp ? 16 : 4) : null,
        );
        if (!mesh) throw new Error(`${how} lands off the picture.`);
        const exact = exactMapped(
          floats,
          width,
          height,
          mesh.points,
          mesh.cells,
          image,
          !distorted,
        );
        const result = placedPicture(device, picture, placement, image);
        out[`gpu ${how} ${name}`] = shownApart(
          await floatsOf(device, result),
          exact,
        );
        closePicture(device, result);
        out[`8-bit ${how} ${name}`] = shownApart(
          bytesOf(drawPlaced(pictures[name], placement, image)),
          exact,
        );
      }
      const parts: Record<string, Rect> = {
        part: { x: 0.25, y: 0.125, width: 0.5, height: 0.5 },
        'part past the edge': { x: -0.1, y: 0.3, width: 0.7, height: 0.9 },
      };
      for (const [how, area] of Object.entries(parts)) {
        const result = partOfPicture(device, picture, area);
        const size = { width: result.width, height: result.height };
        const dx = -area.x * width;
        const dy = -area.y * height;
        const mesh = meshOf(
          (s, t) => [s * width + dx, t * height + dy],
          size,
          null,
        );
        if (!mesh) throw new Error(`${how} is empty.`);
        const exact = exactMapped(
          floats,
          width,
          height,
          mesh.points,
          1,
          size,
          false,
        );
        out[`gpu ${how} ${name}`] = shownApart(
          await floatsOf(device, result),
          exact,
        );
        closePicture(device, result);
        out[`8-bit ${how} ${name}`] = shownApart(
          bytesOf(partOf(pictures[name], area)),
          exact,
        );
      }
    }
  } finally {
    release(device, pictures, gpu);
  }
  return out;
}

/**
 * Fading one picture into another (`mixedPictures`, a board's layers
 * into the picture under them) and cutting a knockout layer's shape down
 * to its ground (`knockedOutPicture`), against the exact result: at full
 * and part opacity, through a mask and not; to a ground and to clear. The
 * 8-bit side rounds each of its canvas steps, so it is only reported.
 */
export async function parityMix(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  const pictures: Pictures = {
    ...picturesOf(width, height),
    mask: await createImageBitmap(fadeMask(width, height)),
  };
  const gpu = await uploaded(device, pictures);
  const below = gpu.opaque;
  const above = gpu['see-through'];
  const mask = gpu.mask;
  const read = async (result: Picture) => {
    const floats = await floatsOf(device, result);
    closePicture(device, result);
    return floats;
  };
  try {
    for (const opacity of [100, 60]) {
      for (const masked of [false, true]) {
        const name = `mixed ${opacity}${masked ? ' masked' : ''}`;
        const exact = exactFaded(
          below.floats,
          above.floats,
          masked ? mask.floats : null,
          opacity,
        );
        out[`gpu ${name}`] = shownApart(
          await read(
            mixedPictures(
              device,
              below.picture,
              above.picture,
              opacity,
              masked ? mask.picture : null,
            ),
          ),
          exact,
        );
        const canvasMask = masked ? fadeMask(width, height) : null;
        out[`8-bit ${name}`] = shownApart(
          bytesOf(
            mixedInto(
              pictures.opaque,
              await createImageBitmap(pictures['see-through']),
              opacity,
              canvasMask,
            ),
          ),
          exact,
        );
      }
    }
    for (const ground of [true, false]) {
      const name = `knocked out ${ground ? 'to the ground' : 'to clear'}`;
      const exact = exactFaded(
        below.floats,
        ground ? mask.floats : null,
        above.floats,
        100,
      );
      out[`gpu ${name}`] = shownApart(
        await read(
          knockedOutPicture(
            device,
            below.picture,
            ground ? mask.picture : null,
            above.picture,
          ),
        ),
        exact,
      );
      out[`8-bit ${name}`] = shownApart(
        bytesOf(
          knockedOut(
            pictures.opaque,
            ground ? pictures.mask : null,
            pictures['see-through'],
          ),
        ),
        exact,
      );
    }
  } finally {
    pictures.mask.close();
    release(device, pictures, gpu);
  }
  return out;
}
