import type { AreaHair } from '../../core/area/area';
import type { Size } from '../../core/types';
import type { RenderContext } from '../../layers/define';
import { VITMATTE_SMALL } from '../../models/catalog';
import { coverOf } from '../../selection/edging/capsules';
import { noiseTable, type PhotoNoise } from '../../selection/edging/noise';
import { strokeSwath } from '../../selection/edging/strokes';
import { type HairAsk, hairFound } from '../../selection/hair/hair';
import { IN, OUT } from '../../selection/hair/trimap';
import { taken } from '../breath';
import { type Asker, answered, digestOf } from './answering';
import { rememberedOf } from './model-answers';
import { hex, pixelsHash, planesKept } from './model-pictures';
import { onnxSession } from './onnx';

/*
 * Worker only. The hair along a selection's edge (`selection/hair`), found
 * by the hair item's model, from the device's model store. What it found
 * is a mask the picture's size, kept with the photo: the model looks for
 * seconds, on a large photo at many squares.
 */

const ITEM = 'hair';
const LOADING = 'Loading the model that knows hair…';
const MISSING =
  'Couldn’t load the model that knows hair. Check your connection and try again.';
/** The model takes sides of so many pixels, and no others. */
const STEP = 32;

/** The picture and its trimap as the model takes them, blank past the picture. */
function planesOf({ rgba, trimap, width, height }: HairAsk) {
  const [w, h] = [width, height].map((side) => Math.ceil(side / STEP) * STEP);
  const count = w * h;
  const planes = new Float32Array(4 * count);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [from, to] = [y * width + x, y * w + x];
      for (let c = 0; c < 3; c++) {
        planes[c * count + to] = rgba[from * 4 + c] / 127.5 - 1;
      }
      const asked = trimap[from];
      planes[3 * count + to] = asked === IN ? 1 : asked === OUT ? 0 : 0.5;
    }
  }
  return { planes, w, h };
}

async function session(status: RenderContext['status']) {
  const loaded = await onnxSession(ITEM, status, LOADING).catch(() => null);
  if (!loaded) throw new Error(MISSING);
  if (loaded.model !== VITMATTE_SMALL.id) {
    throw new Error('This model of hair is not supported.');
  }
  return async (asked: HairAsk): Promise<Uint8Array> => {
    const { planes, w, h } = planesOf(asked);
    const said = await loaded.session.run({
      [loaded.session.inputNames[0]]: new loaded.ort.Tensor('float32', planes, [
        1,
        4,
        h,
        w,
      ]),
    });
    const { data } = said[loaded.session.outputNames[0]];
    const { width, height } = asked;
    const out = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const alpha = data[y * w + x];
        out[y * width + x] = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
      }
    }
    return out;
  };
}

/** The mask's edge found again, all of it. */
type Found = Size & { data: Uint8ClampedArray };

const MASKS = planesKept<Found>({
  to: ({ width, height, data }) => ({
    about: { width, height },
    planes: { data },
  }),
  from({ about, planes: { data } }) {
    const { width, height } = about as Size;
    if (
      !(data instanceof Uint8ClampedArray) ||
      data.length !== width * height
    ) {
      throw new Error('not a mask');
    }
    return { width, height, data };
  },
});

/** Few: each is as large as the photo. */
const founds = rememberedOf<Found>(ITEM, 2);

/** What `strokes` of a brush cover of a picture `size` large, a byte a pixel. */
function coveredBy(
  strokes: AreaHair['strokes'],
  brush: 'find' | 'back',
  size: Size,
): Uint8Array | null {
  const own = strokes?.filter((stroke) => stroke.brush === brush) ?? [];
  if (!own.length) return null;
  const all = new Uint8Array(size.width * size.height);
  const one = new Uint8Array(all.length);
  for (const stroke of own) {
    const swath = strokeSwath(stroke, size);
    if (!coverOf(swath, { x: 0, y: 0, ...size }, 0, one)) continue;
    for (let p = 0; p < all.length; p++) if (one[p] > all[p]) all[p] = one[p];
  }
  return all;
}

export type HairPicture = {
  /** What it looks at, for its name and its size. */
  input: ImageBitmap;
  /** Reads it made `size` large, straight RGBA, a box at a time. */
  read: Parameters<typeof hairFound>[3]['picture'];
  /** How much of it is only noise. */
  noise: () => Promise<PhotoNoise>;
};

/**
 * A mask (a byte a pixel, `size` large) with the hair along its edge found
 * by the model in the picture, and put back as it was where a brush says.
 * `at`: told how far it is; what it throws stops it.
 */
export async function hairIn(
  mask: Uint8Array | Uint8ClampedArray,
  size: Size,
  { reach, strokes }: Pick<AreaHair, 'reach' | 'strokes'>,
  { input, read, noise }: HairPicture,
  status: RenderContext['status'],
  asker?: Asker,
  at?: (done: number) => void,
): Promise<Uint8Array> {
  const short = Math.min(size.width, size.height);
  const finds = strokes?.filter(({ brush }) => brush === 'find') ?? [];
  // What it is found on is part of what is asked: the mask, to the byte.
  const of = hex(await crypto.subtle.digest('SHA-256', new Uint8Array(mask)));
  const named = await digestOf([of, size.width, size.height, reach, finds]);
  const work = async (): Promise<Found> => {
    const ask = await session(status);
    status('Finding the hair…');
    const data = await hairFound(
      mask,
      size,
      (reach * short) / 100,
      {
        picture: read,
        ask,
        at,
        noise: async () => noiseTable(await noise()),
        take: (steps) => taken(steps),
      },
      finds.length
        ? (first) => coveredBy(finds, 'find', first) as Uint8Array
        : null,
    );
    return { ...size, data: new Uint8ClampedArray(data.buffer as ArrayBuffer) };
  };
  const find = () => founds.of(input, named, work);
  const found = asker
    ? await answered(
        {
          kind: ITEM,
          item: ITEM,
          ask: named,
          named,
          on: input,
          hash: () => pixelsHash(input),
          missing: MISSING,
        },
        asker,
        MASKS,
        find,
      )
    : await find();
  const back = coveredBy(strokes, 'back', size);
  const out = new Uint8Array(found.data);
  if (back) {
    for (let p = 0; p < out.length; p++) {
      if (back[p]) out[p] += ((mask[p] - out[p]) * back[p]) / 255;
    }
  }
  return out;
}
