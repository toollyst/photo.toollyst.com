import { fitScale } from '../../render/canvas';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfLevels,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { sizedPicture } from '../../render/gpu/resample-filter';
import type { LevelPixels } from '../../retouch/pixels';
import { boundaryWarp, cropToFilled } from '../../stack/boundary-warp';
import { fillEdges } from '../../stack/fill-edges';
import {
  grayOf,
  type PanoramaLayout,
  panoramaBounds,
  planPanorama,
  scalePlan,
  stitch,
} from '../../stack/panorama';
import { MATCH_SIDE } from './render';
import type { panorama } from './spec';

/*
 * Worker only. Photomerge on the GPU engine (`render.ts`): each shot read
 * from its unrounded floats at this photo's height as the 8-bit layer's
 * canvas draws it (Photoshop's bicubic), matched on small copies, stitched
 * with its seams blended and exposures evened out, its edge warped or
 * filled, on the CPU (`stack/panorama.ts`: a solver over every shot at
 * once), in unrounded levels, light past white kept.
 */

/** `picture` at `width` × `height` as levels (0–255, unrounded). */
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

export const gpuPanorama: GpuRenderer<typeof panorama.props> = async (
  input,
  props,
  { device, photo, scale, status },
) => {
  const others = props.photos
    .map((id) => photo(id))
    .filter((shot): shot is Picture => shot !== null);
  if (!others.length) return input;
  // Every shot at this photo's height: the same camera's shots stay one scale.
  const shots = [input, ...others].map((shot) => ({
    shot,
    width: Math.round((shot.width * input.height) / shot.height),
    height: input.height,
  }));
  status('Finding where the photos meet…');
  const widest = Math.max(input.height, ...shots.map(({ width }) => width));
  const small = Math.min(1, MATCH_SIDE / widest);
  const grays = [];
  for (const { shot, width, height } of shots) {
    grays.push(
      grayOf(
        await levelsAt(
          device,
          shot,
          Math.max(8, Math.round(width * small)),
          Math.max(8, Math.round(height * small)),
        ),
      ),
    );
  }
  const plan = planPanorama(grays, String(props.layout) as PanoramaLayout);
  if (plan.placed.length < 2) {
    throw new Error(
      'These photos don’t overlap enough to stitch. Pick shots that share about a third of the scene.',
    );
  }
  status('Stitching…');
  const full = scalePlan(plan, 1 / small);
  const { minX, minY, maxX, maxY } = panoramaBounds(full);
  // As the 8-bit layer, the full-size panorama fits a canvas; the preview shrinks alike.
  const fit = fitScale((maxX - minX) / scale, (maxY - minY) / scale);
  const warp = props.boundaryWarp / 100;
  const photos = [];
  for (const { shot, width, height } of shots) {
    photos.push(await levelsAt(device, shot, width, height));
  }
  let out = stitch(photos, full, {
    scale: fit,
    blend: props.blend,
    crop: props.crop && !warp && !props.fillEdges,
  });
  if (warp) {
    status('Warping the edges…');
    out = boundaryWarp(out, warp);
  }
  if (props.fillEdges) {
    status('Filling the edges…');
    out = fillEdges(out);
  } else if (props.crop && warp) out = cropToFilled(out);
  return pictureOfLevels(device, out);
};
