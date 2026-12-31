import { type Affine, multiplyAffine } from '../core/place/affine';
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

/** What is added to the colors of what is lifted, a level each of `width` × `height` RGBA, less below 0. */
export type Light = LevelPixels;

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
): Light {
  const hole = new Uint8Array(width * height);
  for (let i = 0; i < hole.length; i++) {
    const at = i * 4 + 3;
    hole[i] = mask[at] > FAINT || (unknown && unknown[at] > FAINT) ? 1 : 0;
  }
  const from = levelsOf(source, width, height);
  const healed = healPatch(levelsOf(target, width, height), from, hole);
  const data = new Float32Array(source.length);
  for (let i = 0; i < source.length; i++) {
    if (i % 4 < 3) data[i] = (healed.data[i] - from.data[i]) * match;
  }
  return { width, height, data };
}

/** Parts of a level, and of the way between two cells: whole numbers are quicker. */
const ONE = 256;
/** Both of them. */
const BITS = 16;
const HALF = 1 << (BITS - 1);

/**
 * The pixels of `part` of what is lifted in its light: `photo` it as it is
 * without, its corner at (`x`, `y`), straight RGBA; `box` where the light
 * lies. The same as `layLight`, a pixel at a time: much quicker where
 * nothing but the light changes.
 */
export function litIn(
  photo: { data: Bytes; width: number; height: number; x: number; y: number },
  light: Light,
  box: Rect,
  part: Rect,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(part.width * part.height * 4);
  const left = Math.max(part.x, photo.x);
  const right = Math.min(part.x + part.width, photo.x + photo.width);
  const top = Math.max(part.y, photo.y);
  const bottom = Math.min(part.y + part.height, photo.y + photo.height);
  if (right <= left || bottom <= top) return out;
  const { width: w, height: h, data: by } = light;
  // Between which of its columns each of ours is, and how far.
  const wide = right - left;
  const from = new Int32Array(wide);
  const to = new Int32Array(wide);
  const far = new Int32Array(wide);
  const place = (at: number, start: number, length: number, count: number) =>
    Math.min(
      count - 1,
      Math.max(0, ((at + 0.5 - start) / length) * count - 0.5),
    );
  for (let i = 0; i < wide; i++) {
    const u = place(left + i, box.x, box.width, w);
    const cell = Math.floor(u);
    from[i] = cell * 3;
    to[i] = Math.min(w - 1, cell + 1) * 3;
    far[i] = Math.round((u - cell) * ONE);
  }
  const row = new Int32Array(w * 3);
  for (let y = top; y < bottom; y++) {
    const v = place(y, box.y, box.height, h);
    const line = Math.floor(v);
    const next = Math.min(h - 1, line + 1);
    const down = v - line;
    for (let x = 0; x < w; x++) {
      const [a, b] = [(line * w + x) * 4, (next * w + x) * 4];
      for (let c = 0; c < 3; c++) {
        row[x * 3 + c] = Math.round(
          (by[a + c] + (by[b + c] - by[a + c]) * down) * ONE,
        );
      }
    }
    let i = ((y - photo.y) * photo.width + left - photo.x) * 4;
    let o = ((y - part.y) * part.width + left - part.x) * 4;
    const { data } = photo;
    for (let x = 0; x < wide; x++, i += 4, o += 4) {
      const alpha = data[i + 3];
      if (!alpha) continue;
      const a = from[x];
      const b = to[x];
      const t = far[x];
      const back = ONE - t;
      out[o] = data[i] + ((row[a] * back + row[b] * t + HALF) >> BITS);
      out[o + 1] =
        data[i + 1] + ((row[a + 1] * back + row[b + 1] * t + HALF) >> BITS);
      out[o + 2] =
        data[i + 2] + ((row[a + 2] * back + row[b + 2] * t + HALF) >> BITS);
      out[o + 3] = alpha;
    }
  }
  return out;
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

/** A light as what is added to colors, and what is taken from them. */
export function lightCanvases({ width, height, data }: Light) {
  const [more, less] = [1, -1].map((way) =>
    canvasFrom(
      Uint8ClampedArray.from(data, (by, i) => (i % 4 === 3 ? 255 : by * way)),
      width,
      height,
    ),
  );
  return { more, less };
}

/** Lays a light over what is on a canvas in `part`: `less` taken from it first, then `more` added, none past black or white. */
export function layLight(
  context: OffscreenCanvasRenderingContext2D,
  { more, less }: ReturnType<typeof lightCanvases>,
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
