import { letGoOfBytes } from '../../core/let-go';
import type { Box } from '../../core/pixels/spill-plane';
import type { StitchedPart } from '../../merge-worker/protocol';
import { createCanvas, fitScale } from '../../render/canvas';
import { away, awayOnce, sharedOut } from '../../render/merging';
import { heldShots } from '../../render/shots';
import {
  grayOf,
  type gridOf,
  type PanoramaLayout,
  type PanoramaPlan,
  type Pixels,
  panoramaBounds,
  partSeams,
  type StitchSeams,
  scalePlan,
  shotsIn,
  stitchLayout,
  tilted,
} from '../../stack/panorama';
import { partsOf, type ShotSource, shotBoxes } from '../../stack/spilled';
import type { LayerRenderer } from '../define';
import { MATCH_SIDE } from './match';
import type { panorama } from './spec';

/*
 * Worker only. Stitches a photo with others that overlap it
 * (`stack/panorama.ts`). The shots stay the pictures they are: only what a
 * part of the panorama reads of them is taken out, so many of them take
 * no more memory than a few. Working it out is the merge workers'
 * (`render/merging.ts`).
 */

/** A part of the panorama made at once, on its own grid of blocks. */
const PART = 512;

/** `box` of a picture drawn `width` × `height`. */
function readPart(
  picture: CanvasImageSource,
  { width, height }: { width: number; height: number },
  box: Box,
): Uint8ClampedArray {
  const [canvas, context] = createCanvas(box.width, box.height);
  context.drawImage(picture, -box.x, -box.y, width, height);
  const { data } = context.getImageData(0, 0, box.width, box.height);
  canvas.width = 0;
  return data;
}

export const renderPanorama: LayerRenderer<typeof panorama.props> = async (
  input,
  props,
  context,
) => {
  const { scale, status, progress, check } = context;
  if (!props.photos.length) return input;
  const shots = await heldShots(input, props.photos, context, 1);
  if (shots.count < 2) return input;
  // Every shot at this photo's height: the same camera's shots stay one scale.
  const sizes = shots.sizes.map((shot) => ({
    width: Math.round((shot.width * input.height) / shot.height),
    height: input.height,
  }));
  status('Finding where the photos meet…');
  const widest = Math.max(input.height, ...sizes.map(({ width }) => width));
  const small = Math.min(1, MATCH_SIDE / widest);
  const grays = [];
  for (const [k, { width, height }] of sizes.entries()) {
    const less = {
      width: Math.max(8, Math.round(width * small)),
      height: Math.max(8, Math.round(height * small)),
    };
    grays.push(
      grayOf({
        ...less,
        data: readPart(await shots.get(k), less, { x: 0, y: 0, ...less }),
      }),
    );
  }
  check();
  const kind = String(props.layout) as PanoramaLayout;
  const plan = await awayOnce<PanoramaPlan>(
    grays.map(({ data }) => data),
    `plan:${kind}`,
    { type: 'plan', grays, layout: kind },
  );
  check();
  if (plan.placed.length < 2) {
    throw new Error(
      'These photos don’t overlap enough to stitch. Pick shots that share about a third of the scene.',
    );
  }
  const joined = new Set(plan.placed.map(({ index }) => index));
  context.leftOut?.(
    grays.flatMap((_, k) =>
      joined.has(k) ? [] : [shots.idOf(k)].filter((id) => id !== null),
    ),
  );
  status('Stitching…');
  const full = tilted(scalePlan(plan, 1 / small), props.turn);
  const { minX, minY, maxX, maxY } = panoramaBounds(full);
  // The full-size panorama must fit in a canvas; the preview shrinks alike.
  const fit = fitScale((maxX - minX) / scale, (maxY - minY) / scale);
  const warp = props.boundaryWarp / 100;
  const layout = stitchLayout(full, fit);
  const sources = full.placed.map(
    ({ index }): ShotSource => ({
      ...sizes[index],
      async read(box) {
        const { width, height } = shots.sizes[index];
        const drawn = sizes[index];
        if (width !== drawn.width || height !== drawn.height) {
          return readPart(await shots.get(index), drawn, box);
        }
        // At its own size, only the rows asked for are read.
        const rows = await shots.rows(index, box.y, box.y + box.height);
        const data = readPart(rows, rows, { ...box, y: 0 });
        rows.close();
        return data;
      },
    }),
  );
  // Each shot once, whole, for the small grid the seams are worked out on.
  const reach: Float32Array[] = [];
  const colors: Float32Array[] = [];
  const grids = await sharedOut<ReturnType<typeof gridOf>>({ plan: full });
  try {
    for (const [k, { width, height, read }] of sources.entries()) {
      const data = await read({ x: 0, y: 0, width, height });
      check();
      await grids.ask(
        {
          type: 'grid',
          job: grids.job,
          scale: fit,
          k,
          photo: { data, width, height } as Pixels,
        },
        (grid) => {
          reach[k] = grid.reach;
          colors[k] = grid.color;
        },
      );
    }
  } finally {
    await grids.end();
  }
  check();
  const seams = await away<StitchSeams>({
    type: 'seams',
    plan: full,
    scale: fit,
    reach,
    colors,
    blend: props.blend,
    crop: props.crop && !warp && !props.fillEdges,
  });
  check();
  const { box } = seams;
  const [canvas, target] = createCanvas(box.width, box.height);
  const all = Math.ceil(box.width / PART) * Math.ceil(box.height / PART);
  let done = 0;
  const stitching = await sharedOut<StitchedPart>({ plan: full });
  /** Has a part made from what `asked` says of the shots, and more of them where it needs it. */
  const make = async (part: Box, asked: (Box | null)[], round = 0) => {
    if (round > 2) throw new Error('A part of a shot moved while it was read.');
    // Read one after another: a few shots are in hand at a time.
    const parts = await partsOf(sources, asked);
    check();
    await stitching.ask(
      {
        type: 'stitch',
        job: stitching.job,
        scale: fit,
        shots: parts,
        seams: partSeams(layout, seams, part, (k) => asked[k] !== null),
        part,
      },
      ({ data, more }) => {
        if (more) again.push({ part, asked: more, round: round + 1 });
        else {
          target.putImageData(
            new ImageData(
              data as Uint8ClampedArray<ArrayBuffer>,
              part.width,
              part.height,
            ),
            part.x,
            part.y,
          );
          letGoOfBytes(data);
          progress(++done, all);
        }
      },
    );
  };
  const again: { part: Box; asked: (Box | null)[]; round: number }[] = [];
  try {
    for (let x = 0; x < box.width; x += PART) {
      for (let y = 0; y < box.height; y += PART) {
        const part = {
          x,
          y,
          width: Math.min(PART, box.width - x),
          height: Math.min(PART, box.height - y),
        };
        const who = shotsIn(layout, seams, part);
        const boxes = shotBoxes(layout, sources, part, (px, py) => [
          box.x + px,
          box.y + py,
        ]);
        await make(
          part,
          boxes.map((asked, k) => (who.has(k) ? asked : null)),
        );
      }
    }
    while (done < all) {
      const next = again.shift();
      if (next) await make(next.part, next.asked, next.round);
      else await stitching.settled();
    }
  } finally {
    await stitching.end();
  }
  check();
  if (!warp && !props.fillEdges) return canvas;
  status(warp ? 'Warping the edges…' : 'Filling the edges…');
  const { data } = target.getImageData(0, 0, box.width, box.height);
  const out = await away<Pixels>({
    type: 'edges',
    picture: { data, width: box.width, height: box.height },
    warp,
    after: props.fillEdges ? 'fill' : props.crop ? 'crop' : null,
  });
  check();
  const [made, to] = createCanvas(out.width, out.height);
  to.putImageData(
    new ImageData(
      out.data as Uint8ClampedArray<ArrayBuffer>,
      out.width,
      out.height,
    ),
    0,
    0,
  );
  return made;
};
