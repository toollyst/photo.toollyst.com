import { type BlendIf, FULL_RANGE } from '../../core/color/blend-if';
import { isDistorted, pictureMap, warpCells } from '../../core/place/placement';
import type { Placement, Rect } from '../../core/types';
import { MASK_PROPS } from '../../layers/mask';
import { normalizeProps } from '../../schema';
import {
  FIRST_REACH,
  INSIDE,
  LAST_REACH,
  LEAST_WEIGHT,
} from '../../selection/decontaminate';
import { decontaminated, knockedOut, mixedInto, withBlendIf } from '../blend';
import {
  exactBlendIf,
  exactBlur,
  exactDecontaminated,
  exactFaded,
  exactLinear,
  exactLuminance,
  exactMapped,
} from '../exact';
import { knockedOutPicture, mixedPictures } from '../gpu/blend';
import { blendIfPicture } from '../gpu/blend-if';
import { blurPicture } from '../gpu/blur';
import { decontaminatedPicture } from '../gpu/decontaminate';
import { gpuDevice } from '../gpu/device';
import { gpuMaskOf, keepInsidePicture } from '../gpu/mask';
import { type PixelPass, runPixelPass } from '../gpu/pass';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfBitmap,
  pictureOfFloats,
} from '../gpu/picture';
import { meshOf, partOfPicture, placedPicture } from '../gpu/resample';
import { keepInside, type MaskValues, maskOf, maskShape } from '../mask/mask';
import { drawPlaced, partOf } from '../placed';
import {
  alphaApart,
  bytesOf,
  fadeMask,
  layerOf,
  pictureOf,
  shownApart,
} from './bench-pictures';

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
          distorted ? (placement.warp ? warpCells(placement.warp) : 4) : null,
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

/** A layer's mask settings: these, the rest as a new layer has them. */
const maskValues = (values: Partial<MaskValues>) =>
  normalizeProps(MASK_PROPS, values) as unknown as MaskValues;

/** A mask's alpha inverted (`maskInvert`). */
function inverted(mask: Float32Array) {
  const out = new Float32Array(mask.length);
  for (let i = 3; i < mask.length; i += 4) out[i] = 1 - mask[i];
  return out;
}

/**
 * A layer's mask made on the GPU (`gpuMaskOf`) against the exact one, by
 * its alpha: linear gradients (worked out at each pixel's middle), shapes
 * drawn by the canvas with their soft edge (the three box blurs in
 * floats) and inverted, a clipping layer's shape and brightness, a pixel
 * mask stretched to fit; and `keepInsidePicture` as it shows. The 8-bit
 * side rounds its gradient and its brightness and blurs a smaller copy
 * for wide edges, so it is only reported, except a sharp inverted shape,
 * which both make exactly (`8-bit … sharp`).
 */
export async function parityMask(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  const assetSize = {
    width: Math.round(width / 2),
    height: Math.round(height / 3),
  };
  const pictures: Pictures = {
    ...picturesOf(width, height),
    mask: await createImageBitmap(fadeMask(width, height)),
    asset: await createImageBitmap(fadeMask(assetSize.width, assetSize.height)),
  };
  const gpu = await uploaded(device, pictures);
  const photo = gpu.opaque;
  const layer = gpu['see-through'];
  const status = () => {};
  /** Both engines' masks for these settings, against `exact`. */
  const compare = async (
    name: string,
    values: MaskValues,
    exact: Float32Array,
  ) => {
    const mask = await gpuMaskOf(device, values, photo.picture, status, {
      clip: async () => pictureOfBitmap(device, pictures['see-through']),
      asset: async () => gpu.asset.picture,
    });
    if (!mask) throw new Error(`${name}: no mask.`);
    out[`gpu ${name}`] = alphaApart(await floatsOf(device, mask), exact);
    closePicture(device, mask);
    const canvas = await maskOf(values, pictures.opaque, status, {
      clip: async () => createImageBitmap(pictures['see-through']),
      asset: async () => pictures.asset,
    });
    if (!canvas) throw new Error(`${name}: no 8-bit mask.`);
    out[`8-bit ${name}`] = alphaApart(bytesOf(canvas), exact);
  };
  /** A shape as the canvas draws it, in floats. */
  const shapeOf = async (values: MaskValues) => {
    const canvas = await maskShape(
      values,
      pictures.opaque,
      async () => pictures.opaque,
      status,
    );
    if (!canvas) throw new Error('No shape.');
    return Float32Array.from(bytesOf(canvas), (v) => v / 255);
  };
  const sigma = (feather: number) => (Math.min(width, height) * feather) / 200;
  try {
    const lines = {
      down: { x1: 0.5, y1: 0, x2: 0.5, y2: 0.5 },
      slanted: { x1: 0.1, y1: 0.2, x2: 0.8, y2: 0.9 },
      meeting: { x1: 0.4, y1: 0.4, x2: 0.4, y2: 0.4 },
    };
    for (const [how, line] of Object.entries(lines)) {
      for (const invert of [false, true]) {
        const exact = exactLinear(width, height, {
          x1: line.x1 * width,
          y1: line.y1 * height,
          x2: line.x2 * width,
          y2: line.y2 * height,
        });
        await compare(
          `linear ${how}${invert ? ' inverted' : ''}`,
          maskValues({ mask: 'linear', maskLine: line, maskInvert: invert }),
          invert ? inverted(exact) : exact,
        );
      }
    }
    const shapes: Record<string, Partial<MaskValues>> = {
      'rect sharp inverted': {
        mask: 'rect',
        maskFeather: 0,
        maskInvert: true,
      },
      'rect soft': { mask: 'rect', maskFeather: 5 },
      'ellipse soft inverted': {
        mask: 'ellipse',
        maskArea: { x: 0.1, y: 0.3, width: 0.6, height: 0.5 },
        maskFeather: 20,
        maskInvert: true,
      },
      'path soft': { mask: 'path', maskFeather: 12 },
    };
    for (const [how, settings] of Object.entries(shapes)) {
      const values = maskValues(settings);
      const shape = await shapeOf(values);
      const soft = exactBlur(shape, width, height, sigma(values.maskFeather));
      await compare(how, values, values.maskInvert ? inverted(soft) : soft);
    }
    // A clipping layer: its shape, softened, and its brightness.
    await compare(
      'clip soft',
      maskValues({ mask: 'layer', maskLayer: 'clip', maskFeather: 3 }),
      exactBlur(layer.floats, width, height, sigma(3)),
    );
    await compare(
      'clip brightness',
      maskValues({
        mask: 'layer',
        maskLayer: 'clip',
        maskLuminance: true,
        maskFeather: 0,
      }),
      exactLuminance(layer.floats),
    );
    // A pixel mask another size, stretched to fit.
    const mesh = meshOf(
      (s, t) => [s * width, t * height],
      { width, height },
      null,
    );
    if (!mesh) throw new Error('No mesh.');
    await compare(
      'pixels stretched',
      maskValues({ mask: 'pixels', maskImage: 'asset', maskFeather: 0 }),
      exactMapped(
        gpu.asset.floats,
        assetSize.width,
        assetSize.height,
        mesh.points,
        1,
        { width, height },
        false,
      ),
    );
    // A layer with only what is inside a mask kept.
    const exact = Float32Array.from(layer.floats);
    for (let i = 3; i < exact.length; i += 4) exact[i] *= gpu.mask.floats[i];
    const kept = keepInsidePicture(device, layer.picture, gpu.mask.picture);
    out['gpu keep inside'] = shownApart(await floatsOf(device, kept), exact);
    closePicture(device, kept);
    out['8-bit keep inside'] = shownApart(
      bytesOf(keepInside(pictures['see-through'], fadeMask(width, height))),
      exact,
    );
  } finally {
    pictures.mask.close();
    pictures.asset.close();
    release(device, pictures, gpu);
  }
  return out;
}

/**
 * Blend If on the GPU (`blendIfPicture`) against the exact weights, by
 * the mask's alpha: a gray range on the layer, a red one under it, blue
 * ranges on both with a black split set backward, a green one cut hard
 * at whole levels, only the black end moved under it; an opaque layer
 * over itself, a see-through one over a photo, through a mask and not.
 * The 8-bit side rounds each weight to a level, and reads a see-through
 * layer's colors back from a canvas, so only the opaque case holds it to
 * a level (`8-bit … opaque`). Again with both pictures past 0–255 (as
 * after an exposure up, colors below 0 too), where an end with both
 * points at the far end is open and a split one fades on past it
 * (RT-122): the GPU alone (`gpu … bright`).
 */
export async function parityBlendIf(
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
  const settings: Record<string, BlendIf> = {
    'gray self': {
      channel: 'gray',
      self: { black: 30, blackSplit: 90, whiteSplit: 200, white: 250 },
      under: FULL_RANGE,
    },
    'red under': {
      channel: 'red',
      self: FULL_RANGE,
      under: { black: 0, blackSplit: 0, whiteSplit: 120, white: 220 },
    },
    'blue both': {
      channel: 'blue',
      self: { black: 80, blackSplit: 20, whiteSplit: 255, white: 255 },
      under: { black: 10, blackSplit: 60, whiteSplit: 180, white: 230 },
    },
    // Cut hard at whole levels: a byte on the cut falls on the same side.
    'green hard': {
      channel: 'green',
      self: { black: 100, blackSplit: 100, whiteSplit: 180, white: 180 },
      under: FULL_RANGE,
    },
    // Only Underlying's black end moved: its white end stays open above.
    'gray under black': {
      channel: 'gray',
      self: FULL_RANGE,
      under: { black: 40, blackSplit: 80, whiteSplit: 255, white: 255 },
    },
    // A split end whose far point is at the end: a fade that runs on past
    // it, never open (nothing past white shows, as nothing at 255 does).
    'gray self fades to white': {
      channel: 'gray',
      self: { black: 0, blackSplit: 0, whiteSplit: 200, white: 255 },
      under: FULL_RANGE,
    },
    'gray under fades from black': {
      channel: 'gray',
      self: FULL_RANGE,
      under: { black: 0, blackSplit: 50, whiteSplit: 255, white: 255 },
    },
  };
  // Past 0–255: the photo × 2.5 − 0.4 (light past white, shadows below
  // 0) under the see-through layer × 2.2 − 0.1 (its gray crossing white).
  const past = (floats: Float32Array, gain: number, lift: number) =>
    floats.map((v, i) => (i % 4 === 3 ? v : v * gain + lift));
  for (const [name, from, gain, lift] of [
    ['bright under', 'opaque', 2.5, -0.4],
    ['bright layer', 'see-through', 2.2, -0.1],
  ] as const) {
    const floats = past(gpu[from].floats, gain, lift);
    gpu[name] = {
      picture: pictureOfFloats(device, width, height, floats),
      floats,
    };
  }
  const cases = {
    opaque: { layer: 'opaque', masked: false },
    'see-through': { layer: 'see-through', masked: false },
    'see-through masked': { layer: 'see-through', masked: true },
  };
  try {
    for (const [how, setting] of Object.entries(settings)) {
      for (const [name, { layer, masked }] of Object.entries(cases)) {
        const exact = exactBlendIf(
          masked ? gpu.mask.floats : null,
          gpu[layer].floats,
          gpu.opaque.floats,
          setting,
        );
        const result = blendIfPicture(
          device,
          masked ? gpu.mask.picture : null,
          gpu[layer].picture,
          gpu.opaque.picture,
          setting,
        );
        out[`gpu ${how} ${name}`] = alphaApart(
          await floatsOf(device, result),
          exact,
        );
        closePicture(device, result);
        if (name !== 'opaque') {
          const bright = blendIfPicture(
            device,
            masked ? gpu.mask.picture : null,
            gpu['bright layer'].picture,
            gpu['bright under'].picture,
            setting,
          );
          out[`gpu ${how} ${name.replace('see-through', 'bright')}`] =
            alphaApart(
              await floatsOf(device, bright),
              exactBlendIf(
                masked ? gpu.mask.floats : null,
                gpu['bright layer'].floats,
                gpu['bright under'].floats,
                setting,
              ),
            );
          closePicture(device, bright);
        }
        out[`8-bit ${how} ${name}`] = alphaApart(
          bytesOf(
            withBlendIf(
              masked ? fadeMask(width, height) : null,
              pictures[layer],
              pictures.opaque,
              setting,
            ),
          ),
          exact,
        );
      }
    }
  } finally {
    pictures.mask.close();
    release(device, pictures, gpu);
  }
  return out;
}

/** The fully shown pixels of `everyReach`, their colors straight. */
const REACHED: PixelPass = {
  name: 'every reach: inside',
  values: ['inside'],
  pictures: ['mask'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  if (textureLoad(mask, here, 0).a < values.inside) { return vec4f(0.0); }
  return color;
}
`,
};
const RECOLORED: PixelPass = {
  name: 'every reach: recolor',
  values: ['some', 'inside', 'least', 'strength'],
  pictures: ['layer', 'mask', 'near'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let m = textureLoad(mask, here, 0).a;
  let found = textureLoad(near, here, 0);
  if (m < values.some || m >= values.inside || found.a < values.least) { return color; }
  let own = textureLoad(layer, here, 0);
  let t = values.strength * (1.0 - m);
  return vec4f(own.rgb + (found.rgb - own.rgb) * t, own.a);
}
`,
};

/**
 * Decontaminate Colors with every reach blurred and laid from the widest
 * in, so the nearest that finds any is the one left: what stopping at the
 * reach where every pixel has its color (`decontaminatedPicture`) must be
 * to the bit.
 */
function everyReach(
  device: GPUDevice,
  layer: Picture,
  mask: Picture,
  amount: number,
): Picture {
  const some = 0.5 / 255;
  const inside = (INSIDE - 0.5) / 255;
  const shown = runPixelPass(
    device,
    REACHED,
    layer,
    { inside },
    { pictures: { mask } },
  );
  const short = Math.min(layer.width, layer.height);
  let current = layer;
  for (let reach = LAST_REACH; reach >= FIRST_REACH; reach /= 2) {
    const near = blurPicture(device, shown, Math.max(1, (reach / 100) * short));
    const next = runPixelPass(
      device,
      RECOLORED,
      current,
      { some, inside, least: LEAST_WEIGHT, strength: amount / 100 },
      { pictures: { layer, mask, near } },
    );
    closePicture(device, near);
    if (current !== layer) closePicture(device, current);
    current = next;
  }
  closePicture(device, shown);
  return current;
}

/** Masks (their alpha, by the place, 0–1) whose edges are found colors for at the first reach, round spots far apart, only farther out, not all of them, and never. */
const EDGES: Record<string, (down: number, along: number) => number> = {
  narrow: (down) => (down - 0.5) * 60,
  spots: (down, along) =>
    Math.max(
      ...[0.06, 0.94].map((at) => 3 - Math.hypot(along - at, down - at) * 90),
    ),
  wide: (down) => down * 1.02,
  'past every reach': (down) => 0.3 + down * 0.4 + (down > 0.99 ? 1 : 0),
  'nothing shown': () => 0.5,
};

/** How many of the picture's floats differ, by their bits. */
async function bitsApart(device: GPUDevice, a: Picture, b: Picture) {
  const [x, y] = [await floatsOf(device, a), await floatsOf(device, b)].map(
    ({ buffer, byteOffset, length }) =>
      new Uint32Array(buffer, byteOffset, length),
  );
  let apart = 0;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) apart++;
  return apart;
}

/**
 * Decontaminate Colors on the GPU (`decontaminatedPicture`) against the
 * same steps in floats (`decontaminate` on unrounded levels), as they
 * show: an opaque photo and a see-through layer through a soft ellipse,
 * in full and part way. The 8-bit side reads a see-through layer back
 * from a canvas, so only on the opaque photo, where it rounds once, is it
 * held to a level (`8-bit … opaque`). And against every reach worked out
 * (`everyReach`), to the bit, along edges of any width (`bits … `: how
 * many floats differ).
 */
export async function parityDecontaminate(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  const values = maskValues({
    mask: 'ellipse',
    maskArea: { x: 0.15, y: 0.1, width: 0.6, height: 0.75 },
    maskFeather: 8,
  });
  const soft = await maskOf(values, pictureOf(width, height), () => {});
  if (!soft) throw new Error('No mask.');
  const pictures: Pictures = {
    ...picturesOf(width, height),
    mask: await createImageBitmap(soft),
  };
  const gpu = await uploaded(device, pictures);
  try {
    for (const name of ['opaque', 'see-through']) {
      for (const amount of [100, 40]) {
        const exact = exactDecontaminated(
          gpu[name].floats,
          gpu.mask.floats,
          width,
          height,
          amount,
        );
        const result = await decontaminatedPicture(
          device,
          gpu[name].picture,
          gpu.mask.picture,
          amount,
        );
        out[`gpu ${amount} ${name}`] = shownApart(
          await floatsOf(device, result),
          exact,
        );
        if (result !== gpu[name].picture) closePicture(device, result);
        out[`8-bit ${amount} ${name}`] = shownApart(
          bytesOf(decontaminated(pictures[name], soft, amount)),
          exact,
        );
      }
      for (const [edge, alphaAt] of Object.entries(EDGES)) {
        const alpha = new Float32Array(width * height * 4);
        for (let i = 0; i < width * height; i++) {
          alpha[i * 4 + 3] = Math.min(
            1,
            Math.max(
              0,
              alphaAt(
                Math.floor(i / width) / (height - 1),
                (i % width) / (width - 1),
              ),
            ),
          );
        }
        const mask = pictureOfFloats(device, width, height, alpha);
        const { picture } = gpu[name];
        const stopped = await decontaminatedPicture(device, picture, mask, 70);
        const all = everyReach(device, picture, mask, 70);
        out[`bits ${edge} ${name}`] = await bitsApart(device, stopped, all);
        for (const each of [mask, stopped, all]) closePicture(device, each);
      }
    }
  } finally {
    pictures.mask.close();
    release(device, pictures, gpu);
  }
  return out;
}
