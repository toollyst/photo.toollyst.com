import { type Affine, multiplyAffine } from '../core/affine';
import type { Rect } from '../core/types';
import { FAINT } from '../layers/heal/reach';
import { healPatch } from './membrane';
import type { LevelPixels } from './pixels';

/*
 * What a hand lifts off the photo, as it follows the hand (`on-screen.ts`):
 * where it goes on the screen, and how its light goes to what is round it.
 * The membrane that does that (`membrane.ts`) is smooth, so it is worked out
 * on a small copy at every move and laid over the pixels, however many of
 * those there are.
 */

/** Where the photo lies on a screen: its corner, and how many of the screen's pixels one of its has. */
export type OnView = {
  left: number;
  top: number;
  scaleX: number;
  scaleY: number;
};

/** What `go` does to the photo's pixels, done to the screen's. */
export function onScreenAffine(go: Affine, view: OnView): Affine {
  const { left, top, scaleX, scaleY } = view;
  return multiplyAffine(multiplyAffine([scaleX, 0, 0, scaleY, left, top], go), [
    1 / scaleX,
    0,
    0,
    1 / scaleY,
    -left / scaleX,
    -top / scaleY,
  ]);
}

/** The box round where a box goes. */
export function boxThrough(
  [a, b, c, d, e, f]: Affine,
  { x, y, width, height }: Rect,
): Rect {
  const xs = [0, width].flatMap((w) =>
    [0, height].map((h) => a * (x + w) + c * (y + h) + e),
  );
  const ys = [0, width].flatMap((w) =>
    [0, height].map((h) => b * (x + w) + d * (y + h) + f),
  );
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return {
    x: left,
    y: top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top,
  };
}

/** The long side of the copy a light is matched on. */
const MATCHED = 96;

export type Light = {
  /** What is added to its colors, and what is taken from them, on a small copy. */
  more: OffscreenCanvas;
  less: OffscreenCanvas;
};

type Bytes = Uint8ClampedArray;

const levelsOf = (data: Bytes, width: number, height: number): LevelPixels => ({
  width,
  height,
  data: Float32Array.from(data),
});

/**
 * What takes the light of `source` to that of `target` round what `mask`
 * covers, `match` (0–1) of the way: each RGBA bytes, `width` × `height`.
 * What `unknown` covers of the target is about to be another picture: it
 * says nothing.
 */
export function lightOf(
  {
    target,
    source,
    mask,
    unknown,
  }: { target: Bytes; source: Bytes; mask: Bytes; unknown?: Bytes | null },
  width: number,
  height: number,
  match: number,
): { more: Bytes; less: Bytes } {
  const hole = new Uint8Array(width * height);
  for (let i = 0; i < hole.length; i++) {
    const at = i * 4 + 3;
    hole[i] = mask[at] > FAINT || (unknown && unknown[at] > FAINT) ? 1 : 0;
  }
  const from = levelsOf(source, width, height);
  const healed = healPatch(levelsOf(target, width, height), from, hole);
  const more = new Uint8ClampedArray(source.length);
  const less = new Uint8ClampedArray(source.length);
  for (let i = 0; i < source.length; i++) {
    if (i % 4 === 3) {
      more[i] = 255;
      less[i] = 255;
      continue;
    }
    const by = (healed.data[i] - from.data[i]) * match;
    more[i] = by;
    less[i] = -by;
  }
  return { more, less };
}

/** A picture drawn small, as `lightOf` reads it. */
export type Small = {
  width: number;
  height: number;
  read: (draw: (context: OffscreenCanvasRenderingContext2D) => void) => Bytes;
};

/** Cells round what a light is matched for: what is round it says what the light is. */
const ROUND = 3;

/** A box and as much round it as its light is told by. */
export function withRound({ x, y, width, height }: Rect): Rect {
  const by = (ROUND * Math.max(width, height, 1)) / (MATCHED - 2 * ROUND) + 1;
  return {
    x: x - by,
    y: y - by,
    width: width + 2 * by,
    height: height + 2 * by,
  };
}

/** Small copies of what is in `box` of the screen: what they are drawn by draws as on the screen. */
export function smallOf(box: Rect): Small {
  const scale = Math.min(1, MATCHED / Math.max(box.width, box.height));
  const width = Math.max(1, Math.round(box.width * scale));
  const height = Math.max(1, Math.round(box.height * scale));
  return {
    width,
    height,
    read(draw) {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Canvas is not available.');
      context.imageSmoothingQuality = 'medium';
      context.scale(width / box.width, height / box.height);
      context.translate(-box.x, -box.y);
      draw(context);
      return context.getImageData(0, 0, width, height).data;
    },
  };
}

const canvasFrom = (data: Bytes, width: number, height: number) => {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  const image = context.createImageData(width, height);
  image.data.set(data);
  context.putImageData(image, 0, 0);
  return canvas;
};

export const lightCanvases = (
  { more, less }: { more: Bytes; less: Bytes },
  { width, height }: Small,
): Light => ({
  more: canvasFrom(more, width, height),
  less: canvasFrom(less, width, height),
});

/** Lays a light over what is on a canvas in `part`: `less` taken from it first, then `more` added, none past black or white. */
export function layLight(
  context: OffscreenCanvasRenderingContext2D,
  { more, less }: Light,
  box: Rect,
  part: Rect,
) {
  const { x, y, width, height } = part;
  const invert = () => {
    context.globalCompositeOperation = 'difference';
    context.fillStyle = 'white';
    context.fillRect(x, y, width, height);
  };
  const add = (light: OffscreenCanvas) => {
    context.globalCompositeOperation = 'lighter';
    context.drawImage(light, box.x, box.y, box.width, box.height);
  };
  context.save();
  context.beginPath();
  context.rect(x, y, width, height);
  context.clip();
  invert();
  add(less);
  invert();
  add(more);
  context.restore();
}
