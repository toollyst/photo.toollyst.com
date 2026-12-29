import { breath } from '../../render/breath';
import { createCanvas } from '../../render/canvas';
import { heldShots } from '../../render/shots';
import { apply, invertWarp, lineUp, type Warp } from '../../stack/align';
import { type FusionShot, fillSides, fusing } from '../../stack/fusion';
import {
  type GhostAmount,
  ghostShares,
  type SmallShot,
} from '../../stack/ghosts';
import { grayOf, type StackMode, stackRows } from '../../stack/merge';
import type { LayerRenderer } from '../define';
import { ALIGN_SIDE, scaled } from './align-size';
import type { stack } from './spec';

/*
 * Worker only. Merges a photo with others of its scene (`stack/`), a shot
 * at a time however many there are: exposure fusion and focus stacking go
 * through them twice, the rest take a band of rows of all of them at once.
 */

type Size = { width: number; height: number };

/** How much of the pixels of every shot a band holds at once, in bytes. */
const BAND_BYTES = 96 * 2 ** 20;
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
): Uint8ClampedArray {
  const [, context] = createCanvas(size.width, to - from);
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
  context.drawImage(picture, 0, 0, size.width, size.height);
  return context.getImageData(0, 0, size.width, to - from).data;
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
  await breath();
  context.check();
  const warps = props.align
    ? lineUp(
        grays,
        reference,
        less.width,
        less.height,
        mode === 'hdr' ? 'edges' : 'light',
      )
    : grays.map(() => null);
  const warpOf = (n: number): Warp | null => {
    const warp = warps[n];
    return warp && n !== reference ? scaled(warp, width / less.width) : null;
  };
  await breath();
  context.check();

  const [canvas, target] = createCanvas(width, height);
  const steps = order.length;
  if (mode !== 'hdr' && mode !== 'focus') {
    const rows = Math.max(
      16,
      Math.min(height, Math.floor(BAND_BYTES / (width * 4 * steps))),
    );
    for (let from = 0; from < height; from += rows) {
      const to = Math.min(height, from + rows);
      const rowsOf: Uint8ClampedArray[] = [];
      for (const [n, k] of order.entries()) {
        rowsOf.push(linedUp(await shots.get(k), size, warpOf(n), from, to));
      }
      const band = target.createImageData(width, to - from);
      stackRows(rowsOf, mode as StackMode, band.data);
      target.putImageData(band, 0, from);
      context.progress(to, height);
      await breath();
      context.check();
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
    shares = ghostShares(
      small,
      reference,
      less.width,
      less.height,
      ghosts as GhostAmount,
    );
  }
  const work = fusing({ mode, width, height, count: steps });
  let next = work.next();
  for (let done = 0; !next.done; done++) {
    context.progress(done, steps * 2);
    await breath();
    context.check();
    const n = next.value;
    const data = linedUp(await shots.get(order[n]), size, warpOf(n));
    const covered = coveredIn(data);
    if (covered) {
      fillSides(new Uint32Array(data.buffer), covered, width, height);
    }
    const shot: FusionShot = {
      data,
      channels: 4,
      white: 255,
      covered,
      ...(shares ? { share: { ...less, data: shares[n] } } : {}),
    };
    next = work.next(shot);
  }
  const merged = next.value;
  const out = target.createImageData(width, height);
  for (let p = 0; p < width * height; p++) {
    for (let c = 0; c < 3; c++) out.data[p * 4 + c] = merged[p * 3 + c] * 255;
    out.data[p * 4 + 3] = 255;
  }
  target.putImageData(out, 0, 0);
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
