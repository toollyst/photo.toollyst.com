import type { Stroke } from '../../core/types';
import { createCanvas } from '../../render/canvas';
import { healedPicture } from '../../render/gpu/membrane';
import { type GpuRetouch, gpuRetouching } from '../../render/gpu/paint/retouch';
import {
  boxesBytes,
  boxesOfPicture,
  closePicture,
  type Picture,
  pictureOfBitmap,
} from '../../render/gpu/picture';
import type { GpuContext, GpuRenderer } from '../../render/gpu/renderer';
import { holdWorking } from '../../render/memory-budget';
import { alphaOf, moved, strokeCoverage } from '../../render/strokes/retouch';
import { type PixelBox, valuesIn } from '../../retouch/pixels';
import type { PlaneEdges } from '../../retouch/plane';
import { type SpotPlace, SpotSearch } from '../../retouch/spot';
import { brushPixels } from '../../retouch/strokes';
import type { PropsOf } from '../../schema';
import { type BrushPage, brushPages, readTogether } from './plan';
import { areaRound, EDGE, FAINT } from './reach';
import { heal } from './spec';

/*
 * Worker only. The healing brush on the GPU (`render.ts`): what a stroke
 * copies is read on the GPU as the clone stamp reads it (or, for spot
 * healing, from the place around it whose surroundings look most alike,
 * `retouch/spot.ts`, judged on unrounded levels); its texture is bent to
 * meet the picture round the stroke (`render/gpu/membrane.ts`, nothing
 * rounded or clipped) and painted through the brush.
 *
 * Strokes are painted one after another, each on what those before it
 * left. What each asks of the GPU is asked for many at once (`plan.ts`),
 * since every answer is waited for: their brushes are put on a page, put
 * up once and read once, and what is round spots that don't reach each
 * other is read together. Of a spot whose surroundings are most of the
 * photo (a large one, a long line) only the pixels compared are read.
 */

/** The most bytes of pictures a page of brushes has, and what is read together: a tenth of a 24 MP photo. */
const MOST_BYTES = 38_400_000;

/** What a test may set: `MOST_BYTES`, and whether only the pixels compared are read or all round a spot (else whichever is fewer). */
export type HealLimits = { bytes?: number; samples?: boolean };

type Boxed = { stroke: Stroke; box: PixelBox };

/** A spot to find a source for: where it looks, and whether by its samples alone. */
type Spot = { search: SpotSearch; around: PixelBox; samples: boolean };

export const gpuHeal: GpuRenderer<typeof heal.props> = (
  input,
  props,
  context,
) => healedStrokes(input, props, context);

/** The layer's picture (`gpuHeal`), its strokes healed within `limits`. */
export async function healedStrokes(
  input: Picture,
  props: PropsOf<typeof heal.props>,
  { device, under }: Pick<GpuContext, 'device' | 'under'>,
  limits: HealLimits = {},
): Promise<Picture> {
  const { retouch, strokes, keep } = gpuRetouching(
    'heal',
    heal.props,
    props,
    device,
    input,
    under,
  );
  const plane = { top: props.planeTop, bottom: props.planeBottom };
  const boxed = strokes.flatMap((stroke): Boxed[] => {
    const box = retouch.boxOf(stroke, EDGE);
    return box ? [{ stroke, box }] : [];
  });
  const boxes = boxed.map(({ box }) => box);
  for (const page of brushPages(boxes, limits.bytes ?? MOST_BYTES)) {
    const on = boxed.slice(page.from, page.to);
    // The page on its canvas and on the GPU, and its brushes cut apart.
    const held = page.width * page.height * (4 + 2 * 16);
    holdWorking(held);
    try {
      await healPage(device, retouch, on, page, plane, limits);
    } finally {
      holdWorking(-held);
    }
  }
  keep();
  return retouch.painted;
}

/** Paints the strokes of a page, its brushes on the GPU meanwhile. */
async function healPage(
  device: GPUDevice,
  retouch: GpuRetouch,
  on: readonly Boxed[],
  page: BrushPage,
  plane: PlaneEdges,
  limits: HealLimits,
) {
  const canvas = brushesOn(page, (i) =>
    strokeCoverage(on[i].stroke, on[i].box, retouch.width, retouch.height),
  );
  let brushes: Picture[] = [];
  try {
    brushes = brushPictures(device, on, page, canvas);
    const holes = holesOf(on, page, canvas);
    const placeOf = spotPlaces(retouch, on, holes, limits);
    for (const [i, { stroke, box }] of on.entries()) {
      const hole = holes[i];
      if (!hole) {
        retouch.erase(box, brushes[i]);
        continue;
      }
      let source = retouch.copied(stroke, box, plane);
      if (!source) {
        const place = await placeOf(i);
        if (!place) continue;
        source = retouch.shown(moved(box, place));
      }
      let met: Picture | null = null;
      let healed: Picture;
      try {
        met = retouch.shown(box);
        healed = await healedPicture(device, met, source, hole);
      } finally {
        if (met) closePicture(device, met);
        closePicture(device, source);
      }
      try {
        retouch.paint(box, healed, brushes[i]);
      } finally {
        closePicture(device, healed);
      }
    }
  } finally {
    for (const brush of brushes) closePicture(device, brush);
    // Its pixels go now, not whenever the canvas is collected.
    canvas.width = 0;
  }
}

/**
 * The brushes of a page on the GPU, each a picture of its box: put up
 * together, then cut apart there, so each is painted through by the very
 * pass that paints every retouching stroke, and nothing it rounds changes.
 */
function brushPictures(
  device: GPUDevice,
  on: readonly Boxed[],
  page: BrushPage,
  canvas: OffscreenCanvas,
): Picture[] {
  const whole = pictureOfBitmap(device, canvas);
  if (on.length === 1) return [whole];
  try {
    return boxesOfPicture(
      device,
      whole,
      on.map(({ box: { width, height } }, i) => ({
        ...page.at[i],
        width,
        height,
      })),
    );
  } finally {
    closePicture(device, whole);
  }
}

/**
 * A page of brushes, the i-th `drawn(i)`: each on a canvas of its own
 * size, as ever (a canvas draws an edge by its size), then moved to the
 * page by whole pixels. One alone is its own page.
 */
export function brushesOn(
  page: BrushPage,
  drawn: (i: number) => OffscreenCanvas,
): OffscreenCanvas {
  if (page.at.length === 1) return drawn(0);
  const [canvas, context] = createCanvas(page.width, page.height);
  page.at.forEach(({ x, y }, i) => {
    const brush = drawn(i);
    context.drawImage(brush, x, y);
    brush.width = 0;
  });
  return canvas;
}

/**
 * Where each stroke of a page heals, 1s in its box: null for one that
 * takes back. The faintest edge of a soft brush shows nothing: it counts
 * as the ring whose color the healing meets.
 */
function holesOf(
  on: readonly Boxed[],
  page: BrushPage,
  canvas: OffscreenCanvas,
): (Uint8Array | null)[] {
  if (on.every(({ stroke }) => stroke.erase)) return on.map(() => null);
  const box = { x: 0, y: 0, width: page.width, height: page.height };
  // Once for them all: a canvas read twice is drawn by the processor from
  // then on, and otherwise.
  const values = alphaOf(canvas, FAINT);
  return on.map(({ stroke, box: { width, height } }, i) =>
    stroke.erase
      ? null
      : valuesIn({ box, values }, { ...page.at[i], width, height }),
  );
}

/**
 * Where the i-th stroke of a page, a spot, copies from, as the picture
 * shows when it is asked (its turn to be painted): null when no place near
 * it fits. Those after it that no stroke between changes are found with it.
 */
function spotPlaces(
  retouch: GpuRetouch,
  on: readonly Boxed[],
  holes: readonly (Uint8Array | null)[],
  { bytes = MOST_BYTES, samples }: HealLimits,
): (i: number) => Promise<SpotPlace | null> {
  const { width, height } = retouch;
  const bytesOf = (around: PixelBox) => boxesBytes([around]);
  const spotOf = (i: number): Spot | null => {
    const { stroke, box } = on[i];
    const values = holes[i];
    const brush = Math.max(1, brushPixels(stroke, width, height));
    const around = areaRound(box, brush, width, height);
    if (!values || !around) return null;
    const search = SpotSearch.of(
      { box: { ...box, x: box.x - around.x, y: box.y - around.y }, values },
      around.width,
      around.height,
      brush,
    );
    if (!search?.around.length) return null;
    const fewer = search.mostRead * 16 < bytesOf(around);
    return { search, around, samples: samples ?? fewer };
  };
  // Not one with a source given: that it lies off the picture is seen at
  // its turn (`copied`), and it is then a spot alone.
  const spots = on.map(({ stroke }, i) => (stroke.from ? null : spotOf(i)));
  const turns = on.map(({ box }, i) => {
    const spot = spots[i];
    return { box, around: spot && !spot.samples ? spot.around : null };
  });
  const found = new Map<number, SpotPlace | null>();
  return async (i) => {
    if (found.has(i)) return found.get(i) ?? null;
    const own = on[i].stroke.from ? spotOf(i) : spots[i];
    if (!own) return null;
    if (own.samples) return retouch.spotted(own.around, own.search);
    const together = turns[i].around
      ? readTogether(turns, i, bytes, bytesOf)
      : [i];
    const read = together.map((j) => spots[j] ?? own);
    const levels = await retouch.read(read.map(({ around }) => around));
    together.forEach((j, k) => {
      found.set(j, read[k].search.within(levels[k]));
    });
    return found.get(i) ?? null;
  };
}
