import { passesSide } from '../../core/pixels/picture-tiles';
import type { Plane, SpillPool } from '../../core/pixels/spill-plane';
import { type OtherPhoto, otherOfPicture } from '../../render/gpu/other-photo';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfFloats,
} from '../../render/gpu/picture';
import type { GpuContext, GpuRenderer } from '../../render/gpu/renderer';
import { sizedParts, sizedPicture } from '../../render/gpu/resample-filter';
import {
  closeTiled,
  floatsOfTiled,
  planeOfPicture,
  type TiledPicture,
  tiledOfLevels,
  tiledOfPicture,
  tiledOfPlane,
} from '../../render/gpu/tiles';
import { memoryBudget } from '../../render/memory-budget';
import { holding, scratchFree, spilling } from '../../render/spill-work';
import type { LevelPixels } from '../../retouch/pixels';
import type { PropsOf } from '../../schema';
import { boundaryWarp, cropToFilled } from '../../stack/boundary-warp';
import { panoramaWork } from '../../stack/budget';
import { CLEAR_ALPHA, type FillCut } from '../../stack/fill-edges';
import {
  grayOf,
  type PanoramaLayout,
  planPanorama,
  planSteps,
  scalePlan,
  stitchSize,
} from '../../stack/panorama';
import { boundaryWarpSpilled, cropToFilledSpilled } from '../../stack/spilled';
import {
  croppedEdges,
  fillEdgesOf,
  filledPlane,
  warpedEdges,
  warpedPlane,
} from './edges-gpu';
import { MATCH_SIDE } from './match';
import type { panorama } from './spec';
import { type ShotRead, Stitcher } from './stitch-gpu';

/*
 * Worker only. Photomerge on the GPU engine (`render.ts`): each shot read
 * from its unrounded floats at this photo's height as the 8-bit layer's
 * canvas draws it (Photoshop's bicubic), matched on small copies on the
 * CPU (`stack/panorama.ts`: a solver over every shot at once), stitched
 * with its seams blended and exposures evened out on the GPU
 * (`stitch-gpu.ts`), and its edge warped or filled there too
 * (`edges-gpu.ts`), light past white kept. Only a panorama past one
 * texture a side, warped and cropped, has its edge worked out on the CPU,
 * in unrounded levels.
 *
 * Made at its own size, never shrunk to a canvas or a texture (the 8-bit
 * layer shrinks it to the canvas's 16384 px; high-bit-pipeline.md §3): a
 * shot sized past one texture is sized in tiles, and the panorama comes
 * out as tiles that each fit (`panoramaTiles`). What it holds meanwhile is
 * weighed against the engine's memory budget first (`stack/budget.ts`):
 * within it, in memory; past it, a band at a time with the rest on the
 * disk's scratch (the same pixels), and only a disk without room for that
 * says no.
 */

type Props = PropsOf<typeof panorama.props>;

/**
 * `picture` at `width` × `height` (a small copy, to match on) as levels
 * (0–255, unrounded).
 */
async function levelsAt(
  device: GPUDevice,
  picture: Picture,
  width: number,
  height: number,
): Promise<LevelPixels> {
  const sized = sizedPicture(device, picture, width, height);
  const data = await floatsOf(device, sized);
  if (sized !== picture) closePicture(device, sized);
  for (let i = 0; i < data.length; i++) data[i] *= 255;
  return { data, width, height };
}

/** A shot kept in a plane (floats, 0–1) read a box at a time, each put up for that. */
const shotOfPlane = (
  device: GPUDevice,
  plane: Plane,
  pool: SpillPool,
): ShotRead => ({
  width: plane.width,
  height: plane.height,
  read: async (box, use) => {
    const floats = (await plane.read(box)) as Float32Array;
    let picture: Picture;
    try {
      picture = pictureOfFloats(device, box.width, box.height, floats);
    } finally {
      pool.done(floats);
    }
    try {
      await use(picture, box.x, box.y);
    } finally {
      closePicture(device, picture);
    }
  },
});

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
  {
    side: asked,
    one = false,
    cut: fillCut,
  }: {
    side?: number;
    one?: boolean;
    /** How a fill is divided (`FILL_CUT`): less for tests. */
    cut?: FillCut;
  } = {},
): Promise<TiledPicture> {
  const texture = device.limits.maxTextureDimension2D;
  const side = Math.min(texture, asked ?? Number.POSITIVE_INFINITY);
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
  // Its edge is warped and filled in one texture; past that (G11), warped
  // and cropped to fit on the CPU, and never filled.
  const stitched = stitchSize(full);
  const past = passesSide(stitched.width, stitched.height, texture);
  // Its own size, never shrunk; past the memory budget, a band at a time
  // on the disk's scratch, and said so before any shot is read at full
  // size when the disk has no room.
  const size = panoramaWork(
    full,
    memoryBudget(),
    { warp: warp > 0, fill: props.fillEdges, cpu: past, cut: fillCut },
    scratchFree(),
  );
  const notOne = (width: number, height: number, only = one) =>
    only && passesSide(width, height, side)
      ? new Error(
          `This panorama is ${width} × ${height} px, over the ${side} px a side the GPU engine holds in one picture yet.`,
        )
      : null;
  // Uncropped, it comes out at that size: said before it is made.
  const cropped = props.crop && !props.fillEdges;
  const early = cropped
    ? null
    : notOne(size.width, size.height, one || (props.fillEdges && past));
  if (early) throw early;
  status('Stitching…');
  const cut = {
    blend: props.blend,
    crop: props.crop && !warp && !props.fillEdges,
  };
  const after = warp > 0 || props.fillEdges;
  // The CPU's parts after it work on levels.
  const scale = after && past ? 255 : 1;
  if (size.spill) {
    return spilling('This panorama', size, size.spill, async (pool) => {
      const planes: Plane[] = [];
      for (const { shot, width, height } of shots) {
        planes.push(
          await withPicture(shot, (picture) =>
            planeOfPicture(device, picture, width, height, pool, { side }),
          ),
        );
      }
      const stitcher = await Stitcher.of(
        device,
        full,
        planes.map((plane) => shotOfPlane(device, plane, pool)),
        cut,
        side,
        step,
      );
      let made: Plane;
      try {
        made = await stitcher.plane(pool, scale);
      } finally {
        stitcher.close();
      }
      step();
      for (const plane of planes) plane.close();
      const then = (next: Plane) => {
        if (next !== made) made.close();
        made = next;
      };
      if (warp) {
        status('Warping the edges…');
        then(
          past
            ? await boundaryWarpSpilled(made, warp, pool)
            : await warpedPlane(device, made, warp, pool),
        );
        step();
      }
      if (props.fillEdges) {
        status('Filling the edges…');
        const picture = await filledPlane(device, made, pool, fillCut);
        step();
        return tiledOfPicture(device, picture, side);
      }
      if (props.crop && warp) {
        then(
          await cropToFilledSpilled(made, pool, past ? undefined : CLEAR_ALPHA),
        );
        step();
      }
      const late = notOne(made.width, made.height);
      if (late) throw late;
      return tiledOfPlane(device, made, side, pool, scale);
    });
  }
  const sized: Picture[] = [];
  let tiled: TiledPicture;
  try {
    const reads: ShotRead[] = [];
    for (const { shot, width, height } of shots) {
      if (shot.width === width && shot.height === height) {
        reads.push({
          width,
          height,
          read: (_, use) => withPicture(shot, async (it) => use(it, 0, 0)),
        });
      } else if (passesSide(width, height, side)) {
        // Past one texture at this size: sized a box at a time.
        reads.push({
          width,
          height,
          read: (box, use) =>
            withPicture(shot, (it) =>
              sizedParts(device, it, width, height, [box], async (part) =>
                use(part, box.x, box.y),
              ),
            ),
        });
      } else {
        const picture = await withPicture(shot, async (it) =>
          sizedPicture(device, it, width, height),
        );
        sized.push(picture);
        reads.push({
          width,
          height,
          read: async (_, use) => use(picture, 0, 0),
        });
      }
    }
    const stitcher = await Stitcher.of(device, full, reads, cut, side, step);
    try {
      const late = notOne(stitcher.size.width, stitcher.size.height);
      if (late && !after) throw late;
      tiled = await stitcher.tiles(after && !past ? texture : side);
    } finally {
      stitcher.close();
    }
  } finally {
    for (const picture of sized) closePicture(device, picture);
  }
  step();
  if (!after) return tiled;
  if (past) {
    // Warped, and cropped or in tiles.
    const data = await floatsOfTiled(device, tiled).finally(() =>
      closeTiled(device, tiled),
    );
    for (let i = 0; i < data.length; i++) data[i] *= 255;
    let out: LevelPixels = { data, width: tiled.width, height: tiled.height };
    status('Warping the edges…');
    out = boundaryWarp(out, warp);
    step();
    if (props.crop) {
      out = cropToFilled(out);
      step();
    }
    const late = notOne(out.width, out.height);
    if (late) throw late;
    return tiledOfLevels(device, out, side);
  }
  let { picture } = tiled.tiles[0];
  if (warp) {
    status('Warping the edges…');
    picture = await holding(size.parts.warp, async () => {
      const warped = await warpedEdges(device, picture, warp);
      step();
      if (!cropped) return warped;
      const kept = await croppedEdges(device, warped);
      step();
      return kept;
    });
  }
  if (props.fillEdges) {
    status('Filling the edges…');
    try {
      await holding(size.parts.fill, () =>
        fillEdgesOf(device, picture, fillCut),
      );
    } catch (error) {
      closePicture(device, picture);
      throw error;
    }
    step();
  }
  return tiledOfPicture(device, picture, side);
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
