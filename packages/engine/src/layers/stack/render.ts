import { letGoOfBytes } from '../../core/let-go';
import { breath } from '../../render/breath';
import { createCanvas } from '../../render/canvas';
import {
  away,
  awayOnce,
  fusionAway,
  sharedOut,
  type WholeShot,
} from '../../render/merging';
import { heldShots } from '../../render/shots';
import { apply, invertWarp, type Warp } from '../../stack/align';
import { fillSides } from '../../stack/fusion';
import type { GhostAmount, SmallShot } from '../../stack/ghosts';
import { grayOf, type StackMode } from '../../stack/merge';
import type { LayerRenderer } from '../define';
import { ALIGN_SIDE, scaled } from './align-size';
import type { stack } from './spec';

/*
 * Worker only. Merges a photo with others of its scene (`stack/`), a shot
 * at a time however many there are: exposure fusion and focus stacking go
 * through them twice, the rest take a band of rows of all of them at once.
 * Working it out is the merge workers' (`render/merging.ts`).
 */

type Size = { width: number; height: number };

/** How much of the pixels of every shot a band holds at once, in bytes. */
const BAND_BYTES = 48 * 2 ** 20;
/** The red laid over what is left out of the merge, when that is looked at. */
const GHOST = [235, 40, 60];

/**
 * Rows `from` to `to` of `picture` lined up by `warp` at `size` (RGBA
 * bytes), clear where it has none: `warp` says where in it each pixel is.
 */
function linedUp(
  picture: CanvasImageSource,
  size: Size,
  warp: Warp | null,
  from = 0,
  to = size.height,
  /** Where in all of the shot `picture` is, when it is some of its rows: shares of its height. */
  part = { top: 0, height: 1 },
): Uint8ClampedArray {
  const [canvas, context] = createCanvas(size.width, to - from);
  context.imageSmoothingQuality = 'high';
  if (warp) {
    // The warp counts from pixels' middles, a canvas from their corners.
    const [x, y] = apply(warp, -0.5, -0.5);
    const [a, b, c, d, e, f] = invertWarp([
      warp[0],
      warp[1],
      warp[2],
      warp[3],
      x + 0.5,
      y + 0.5,
    ]);
    context.setTransform(a, b, c, d, e, f - from);
  } else context.translate(0, -from);
  context.drawImage(
    picture,
    0,
    part.top * size.height,
    size.width,
    part.height * size.height,
  );
  const { data } = context.getImageData(0, 0, size.width, to - from);
  canvas.width = 0;
  return data;
}

/** Which rows of a shot `height` tall the rows `from` to `to` of it lined up by `warp` at `size` show; null: none. */
function rowsUnder(
  size: Size,
  height: number,
  warp: Warp | null,
  from: number,
  to: number,
): [number, number] | null {
  const ys = [from, to].flatMap((y) =>
    [0, size.width].map((x) => (warp ? apply(warp, x, y)[1] : y)),
  );
  const by = height / size.height;
  // As far as smoothing looks past them.
  const first = Math.max(0, Math.floor(Math.min(...ys) * by) - 3);
  const last = Math.min(height, Math.ceil(Math.max(...ys) * by) + 3);
  return first < last ? [first, last] : null;
}

/** Which of `data`'s pixels (RGBA) are wholly there; undefined when all are. */
function coveredIn(data: Uint8ClampedArray): Uint8Array | undefined {
  const out = new Uint8Array(data.length / 4);
  let all = true;
  for (let p = 0; p < out.length; p++) {
    if (data[p * 4 + 3] === 255) out[p] = 1;
    else all = false;
  }
  return all ? undefined : out;
}

const unitOf = (data: Uint8ClampedArray) => {
  const out = new Float32Array((data.length / 4) * 3);
  for (let p = 0; p < data.length / 4; p++) {
    for (let c = 0; c < 3; c++) out[p * 3 + c] = data[p * 4 + c] / 255;
  }
  return out;
};

export const renderStack: LayerRenderer<typeof stack.props> = async (
  input,
  props,
  context,
) => {
  const { width, height } = input;
  const size = { width, height };
  if (!props.photos.length) return input;
  context.status('Merging photos…');
  const shots = await heldShots(input, props.photos, context, 1);
  if (shots.count < 2) return input;
  const mode = String(props.mode);
  const small = Math.min(1, ALIGN_SIDE / Math.max(width, height));
  const less = {
    width: Math.max(8, Math.round(width * small)),
    height: Math.max(8, Math.round(height * small)),
  };
  const copies: Float32Array[] = [];
  for (let k = 0; k < shots.count; k++) {
    copies.push(unitOf(linedUp(await shots.get(k), less, null)));
    context.check();
  }
  // A bracket from its darkest to its lightest: each beside the one most like it.
  const mean = copies.map((copy) => copy.reduce((sum, v) => sum + v, 0));
  const order = copies.map((_, k) => k);
  if (mode === 'hdr') order.sort((a, b) => mean[a] - mean[b]);
  const reference = order.indexOf(0);
  const grays = order.map((k) =>
    grayOf({ ...less, channels: 3, data: copies[k] }),
  );
  const by = mode === 'hdr' ? 'edges' : 'light';
  const warps: (Warp | null)[] = props.align
    ? await awayOnce(grays, `line-up:${by}:${reference}:${less.width}`, {
        type: 'line-up',
        grays,
        reference,
        ...less,
        by,
      })
    : order.map(() => null);
  const warpOf = (n: number): Warp | null => {
    const warp = warps[n];
    return warp && n !== reference ? scaled(warp, width / less.width) : null;
  };
  context.check();

  const [canvas, target] = createCanvas(width, height);
  const steps = order.length;
  const put = (data: Uint8ClampedArray, from: number) => {
    target.putImageData(
      new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width),
      0,
      from,
    );
    letGoOfBytes(data);
  };
  if (mode !== 'hdr' && mode !== 'focus') {
    const rows = Math.max(
      16,
      Math.min(height, Math.floor(BAND_BYTES / (width * 4 * steps))),
    );
    let done = 0;
    const bands = await sharedOut<Uint8ClampedArray>();
    try {
      for (let from = 0; from < height; from += rows) {
        const to = Math.min(height, from + rows);
        const shotRows: Uint8ClampedArray[] = [];
        for (const [n, k] of order.entries()) {
          const { height: tall } = shots.sizes[k];
          const needed = rowsUnder(size, tall, warpOf(n), from, to);
          if (!needed) {
            shotRows.push(new Uint8ClampedArray(width * (to - from) * 4));
            continue;
          }
          const [first, last] = needed;
          const picture = await shots.rows(k, first, last);
          shotRows.push(
            linedUp(picture, size, warpOf(n), from, to, {
              top: first / tall,
              height: (last - first) / tall,
            }),
          );
          picture.close();
        }
        context.check();
        await bands.ask(
          { type: 'rows', shots: shotRows, mode: mode as StackMode },
          (data) => {
            put(data, from);
            done += to - from;
            context.progress(done, height);
          },
        );
        await breath();
      }
    } finally {
      await bands.end();
    }
    return canvas;
  }

  const ghosts = String(props.ghosts);
  let shares: Float32Array[] | null = null;
  if (mode === 'hdr' && ghosts !== 'off') {
    const small: SmallShot[] = [];
    for (const [n, k] of order.entries()) {
      const data = linedUp(await shots.get(k), less, warps[n]);
      small.push({
        data: unitOf(data),
        covered: coveredIn(data) ?? new Uint8Array(data.length / 4).fill(1),
      });
    }
    shares = await away<Float32Array[]>({
      type: 'ghosts',
      shots: small,
      reference,
      ...less,
      amount: ghosts as GhostAmount,
    });
  }
  /** Shot `n` of them as it is merged: whole, what it hasn't got filled from beside it. */
  const shotOf = async (n: number): Promise<WholeShot> => {
    const data = linedUp(await shots.get(order[n]), size, warpOf(n));
    const covered = coveredIn(data);
    if (covered) {
      fillSides(new Uint32Array(data.buffer), covered, width, height);
    }
    return {
      data,
      channels: 4,
      white: 255,
      covered,
      ...(shares ? { share: { ...less, data: shares[n] } } : {}),
    };
  };
  const merge = await fusionAway({ mode, width, height, count: steps });
  try {
    for (const [pass, take] of [merge.weigh, merge.add].entries()) {
      // The next shot is read while the one before is worked in.
      let working: Promise<void> | null = null;
      for (let n = 0; n < steps; n++) {
        const shot = await shotOf(n);
        await working;
        context.check();
        context.progress(pass * steps + n, steps * 2);
        working = take(shot);
        // Heard of where it is waited for.
        working.catch(() => {});
      }
      await working;
      context.check();
    }
    for (const { from, data } of await merge.made()) put(data, from);
  } finally {
    merge.end();
  }
  if (shares && props.showGhosts) {
    const [left, over] = createCanvas(less.width, less.height);
    const map = over.createImageData(less.width, less.height);
    for (let p = 0; p < less.width * less.height; p++) {
      let least = 1;
      for (const share of shares) least = Math.min(least, share[p]);
      map.data.set([...GHOST, (1 - least) * 160], p * 4);
    }
    over.putImageData(map, 0, 0);
    target.drawImage(left, 0, 0, width, height);
  }
  return canvas;
};
