import { passesSide, tileBoxes } from '../../core/picture-tiles';
import type { Plane } from '../../core/spill-plane';
import { type OtherPhoto, otherOfPicture } from '../../render/gpu/other-photo';
import { closePicture, floatsOf, type Picture } from '../../render/gpu/picture';
import type { GpuContext, GpuRenderer } from '../../render/gpu/renderer';
import { sizedParts, sizedPicture } from '../../render/gpu/resample-filter';
import {
  planeOfPicture,
  type TiledPicture,
  tiledOfLevels,
  tiledOfPlane,
} from '../../render/gpu/tiles';
import { memoryBudget } from '../../render/memory-budget';
import { scratchFree, spilling } from '../../render/spill-work';
import type { LevelPixels } from '../../retouch/pixels';
import type { PropsOf } from '../../schema';
import { boundaryWarp, cropToFilled } from '../../stack/boundary-warp';
import { panoramaWork } from '../../stack/budget';
import { fillEdges } from '../../stack/fill-edges';
import {
  grayOf,
  type PanoramaLayout,
  planPanorama,
  planSteps,
  scalePlan,
  stitch,
} from '../../stack/panorama';
import {
  boundaryWarpSpilled,
  cropToFilledSpilled,
  fillEdgesSpilled,
  stitchSpilled,
} from '../../stack/spilled';
import { MATCH_SIDE } from './match';
import type { panorama } from './spec';

/*
 * Worker only. Photomerge on the GPU engine (`render.ts`): each shot read
 * from its unrounded floats at this photo's height as the 8-bit layer's
 * canvas draws it (Photoshop's bicubic), matched on small copies, stitched
 * with its seams blended and exposures evened out, its edge warped or
 * filled, on the CPU (`stack/panorama.ts`: a solver over every shot at
 * once), in unrounded levels, light past white kept.
 *
 * Made at its own size, never shrunk to a canvas or a texture (the 8-bit
 * layer shrinks it to the canvas's 16384 px; high-bit-pipeline.md §3): a
 * shot sized past one texture is sized in tiles, and the panorama comes
 * out as tiles that each fit (`panoramaTiles`). What it holds meanwhile is
 * weighed against the engine's memory budget first (`stack/budget.ts`):
 * within it, in memory; past it, a band at a time with the rest on the
 * disk's scratch (`stack/spilled.ts`, the same pixels), and only a disk
 * without room for that says no.
 */

type Props = PropsOf<typeof panorama.props>;

/**
 * `picture` at `width` × `height` as levels (0–255, unrounded): sized in
 * tiles of at most `side` when that size passes it.
 */
async function levelsAt(
  device: GPUDevice,
  picture: Picture,
  width: number,
  height: number,
  side: number,
): Promise<LevelPixels> {
  let data: Float32Array;
  if (
    (picture.width === width && picture.height === height) ||
    !passesSide(width, height, side)
  ) {
    const sized = sizedPicture(device, picture, width, height);
    data = await floatsOf(device, sized);
    if (sized !== picture) closePicture(device, sized);
  } else {
    const all = new Float32Array(width * height * 4);
    await sizedParts(
      device,
      picture,
      width,
      height,
      tileBoxes(width, height, side),
      async (part, box) => {
        const floats = await floatsOf(device, part);
        for (let y = 0; y < box.height; y++) {
          all.set(
            floats.subarray(y * box.width * 4, (y + 1) * box.width * 4),
            ((box.y + y) * width + box.x) * 4,
          );
        }
      },
    );
    data = all;
  }
  for (let i = 0; i < data.length; i++) data[i] *= 255;
  return { data, width, height };
}

/**
 * The panorama at its own size as tiles of at most `side` px a side (the
 * GPU's own side unless less is asked for); the input itself (one tile,
 * the caller's to keep) when there is no other shot. The caller closes the
 * tiles (`closeTiled`). With `one`, a panorama past one tile is an
 * error before any tile is made.
 */
export async function panoramaTiles(
  input: Picture,
  props: Props,
  { device, photo, status, progress }: GpuContext,
  { side: asked, one = false }: { side?: number; one?: boolean } = {},
): Promise<TiledPicture> {
  const side = Math.min(
    device.limits.maxTextureDimension2D,
    asked ?? Number.POSITIVE_INFINITY,
  );
  const whole = (picture: Picture): TiledPicture => ({
    width: picture.width,
    height: picture.height,
    tiles: [
      {
        box: { x: 0, y: 0, width: picture.width, height: picture.height },
        picture,
      },
    ],
  });
  const others = props.photos
    .map((id) => photo(id))
    .filter((shot): shot is OtherPhoto => shot !== null);
  if (!others.length) return whole(input);
  /** `use` on a shot's picture: another photo put up for it alone, let go after. */
  const withPicture = async <T>(
    shot: OtherPhoto,
    use: (picture: Picture) => Promise<T>,
  ): Promise<T> => {
    try {
      return await use(await shot.picture());
    } finally {
      shot.letGo();
    }
  };
  // Every shot at this photo's height: the same camera's shots stay one scale.
  const shots = [otherOfPicture(device, input), ...others].map((shot) => ({
    shot,
    width: Math.round((shot.width * input.height) / shot.height),
    height: input.height,
  }));
  // How far: each shot read small, the plan's steps, each shot read at
  // full size, the stitch and what follows it.
  const warp = props.boundaryWarp / 100;
  const count = shots.length;
  const steps =
    count * 2 +
    planSteps(count, String(props.layout) as PanoramaLayout) +
    1 +
    (warp ? 1 : 0) +
    (props.fillEdges || (props.crop && warp) ? 1 : 0);
  let done = 0;
  const step = () => progress?.(++done, steps);
  status('Finding where the photos meet…');
  const widest = Math.max(input.height, ...shots.map(({ width }) => width));
  const small = Math.min(1, MATCH_SIDE / widest);
  const grays = [];
  for (const { shot, width, height } of shots) {
    grays.push(
      grayOf(
        await withPicture(shot, (picture) =>
          levelsAt(
            device,
            picture,
            Math.max(8, Math.round(width * small)),
            Math.max(8, Math.round(height * small)),
            side,
          ),
        ),
      ),
    );
    step();
  }
  const planned = done;
  const plan = planPanorama(
    grays,
    String(props.layout) as PanoramaLayout,
    (planDone) => {
      done = planned + planDone;
      progress?.(done, steps);
    },
  );
  if (plan.placed.length < 2) {
    throw new Error(
      'These photos don’t overlap enough to stitch. Pick shots that share about a third of the scene.',
    );
  }
  const full = scalePlan(plan, 1 / small);
  // Its own size, never shrunk; past the memory budget, a band at a time
  // on the disk's scratch, and said so before any shot is read at full
  // size when the disk has no room.
  const size = panoramaWork(
    full,
    memoryBudget(),
    { warp: warp > 0, fill: props.fillEdges },
    scratchFree(),
  );
  const notOne = (width: number, height: number) =>
    one && passesSide(width, height, side)
      ? new Error(
          `This panorama is ${width} × ${height} px, over the ${side} px a side the GPU engine holds in one picture yet.`,
        )
      : null;
  // Uncropped, it comes out at that size: said before it is made.
  const cropped = props.crop && !props.fillEdges;
  const early = cropped ? null : notOne(size.width, size.height);
  if (early) throw early;
  status('Stitching…');
  if (size.spill) {
    return spilling('This panorama', size, size.spill, async (pool) => {
      const planes = [];
      for (const { shot, width, height } of shots) {
        planes.push(
          await withPicture(shot, (picture) =>
            planeOfPicture(device, picture, width, height, pool, {
              side,
              scale: 255,
            }),
          ),
        );
        step();
      }
      let made: Plane = await stitchSpilled(
        planes,
        full,
        { blend: props.blend, crop: props.crop && !warp && !props.fillEdges },
        pool,
      );
      step();
      for (const plane of planes) plane.close();
      const then = (next: Plane) => {
        if (next !== made) made.close();
        made = next;
      };
      if (warp) {
        status('Warping the edges…');
        then(await boundaryWarpSpilled(made, warp, pool));
        step();
      }
      if (props.fillEdges) {
        status('Filling the edges…');
        then(await fillEdgesSpilled(made, pool));
        step();
      } else if (props.crop && warp) {
        then(await cropToFilledSpilled(made, pool));
        step();
      }
      const past = notOne(made.width, made.height);
      if (past) throw past;
      return tiledOfPlane(device, made, side, pool);
    });
  }
  const photos = [];
  for (const { shot, width, height } of shots) {
    photos.push(
      await withPicture(shot, (picture) =>
        levelsAt(device, picture, width, height, side),
      ),
    );
    step();
  }
  let out = stitch(photos, full, {
    blend: props.blend,
    crop: props.crop && !warp && !props.fillEdges,
  });
  step();
  if (warp) {
    status('Warping the edges…');
    out = boundaryWarp(out, warp);
    step();
  }
  if (props.fillEdges) {
    status('Filling the edges…');
    out = fillEdges(out);
    step();
  } else if (props.crop && warp) {
    out = cropToFilled(out);
    step();
  }
  const late = notOne(out.width, out.height);
  if (late) throw late;
  return tiledOfLevels(device, out, side);
}

/**
 * The layer as one picture, as the GPU engine's steps hand pictures on
 * until they are tiled too (G11): a panorama past the GPU's side is said
 * so, never shrunk.
 */
export const gpuPanorama: GpuRenderer<typeof panorama.props> = async (
  input,
  props,
  context,
) =>
  (await panoramaTiles(input, props, context, { one: true })).tiles[0].picture;
