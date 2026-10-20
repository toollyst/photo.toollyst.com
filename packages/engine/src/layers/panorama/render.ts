import { createCanvas, fitScale } from '../../render/canvas';
import { boundaryWarp, cropToFilled } from '../../stack/boundary-warp';
import type { Gray } from '../../stack/features';
import { fillEdges } from '../../stack/fill-edges';
import {
  type PanoramaLayout,
  type Pixels,
  panoramaBounds,
  planPanorama,
  scalePlan,
  stitch,
} from '../../stack/panorama';
import type { LayerRenderer } from '../define';
import type { panorama } from './spec';

/** The long side photos are matched at: plenty of points, quick to find. */
const MATCH_SIDE = 800;

function pixelsOf(
  picture: CanvasImageSource,
  width: number,
  height: number,
): Pixels {
  const [, context] = createCanvas(width, height);
  context.drawImage(picture, 0, 0, width, height);
  return {
    data: context.getImageData(0, 0, width, height).data,
    width,
    height,
  };
}

const grayOf = ({ data, width, height }: Pixels): Gray => {
  const out = new Float32Array(width * height);
  for (let p = 0; p < out.length; p++) {
    out[p] =
      (0.299 * data[p * 4] +
        0.587 * data[p * 4 + 1] +
        0.114 * data[p * 4 + 2]) /
      255;
  }
  return { data: out, width, height };
};

export const renderPanorama: LayerRenderer<typeof panorama.props> = (
  input,
  props,
  { photo, scale, status },
) => {
  const others = props.photos
    .map((id) => photo(id))
    .filter((shot): shot is ImageBitmap => shot !== null);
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
  const plan = planPanorama(
    shots.map(({ shot, width, height }) =>
      grayOf(
        pixelsOf(
          shot,
          Math.max(8, Math.round(width * small)),
          Math.max(8, Math.round(height * small)),
        ),
      ),
    ),
    String(props.layout) as PanoramaLayout,
  );
  if (plan.placed.length < 2) {
    throw new Error(
      'These photos don’t overlap enough to stitch. Pick shots that share about a third of the scene.',
    );
  }
  status('Stitching…');
  const full = scalePlan(plan, 1 / small);
  const { minX, minY, maxX, maxY } = panoramaBounds(full);
  // The full-size panorama must fit in a canvas; the preview shrinks alike.
  const fit = fitScale((maxX - minX) / scale, (maxY - minY) / scale);
  const warp = props.boundaryWarp / 100;
  let out = stitch(
    shots.map(({ shot, width, height }) => pixelsOf(shot, width, height)),
    full,
    {
      scale: fit,
      blend: props.blend,
      crop: props.crop && !warp && !props.fillEdges,
    },
  );
  if (warp) {
    status('Warping the edges…');
    out = boundaryWarp(out, warp);
  }
  if (props.fillEdges) {
    status('Filling the edges…');
    out = fillEdges(out);
  } else if (props.crop && warp) out = cropToFilled(out);
  const [canvas, context] = createCanvas(out.width, out.height);
  const image = context.createImageData(out.width, out.height);
  image.data.set(out.data);
  context.putImageData(image, 0, 0);
  return canvas;
};
