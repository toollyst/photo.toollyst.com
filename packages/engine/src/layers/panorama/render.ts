import type { Box } from '../../core/spill-plane';
import { breath } from '../../render/breath';
import { createCanvas, fitScale } from '../../render/canvas';
import { heldShots } from '../../render/shots';
import { boundaryWarp, cropToFilled } from '../../stack/boundary-warp';
import { fillEdges } from '../../stack/fill-edges';
import {
  grayOf,
  gridPixel,
  gridRows,
  type PanoramaLayout,
  type Pixels,
  panoramaBounds,
  planPanorama,
  scalePlan,
  stitchLayout,
  stitchRows,
  stitchSeams,
  tilted,
} from '../../stack/panorama';
import { onParts, type ShotSource, shotBoxes } from '../../stack/spilled';
import type { LayerRenderer } from '../define';
import { MATCH_SIDE } from './match';
import type { panorama } from './spec';

/*
 * Worker only. Stitches a photo with others that overlap it
 * (`stack/panorama.ts`). The shots stay the pictures they are: only what a
 * part of the panorama reads of them is taken out, so many of them take
 * no more memory than a few.
 */

/** A part of the panorama made at once, on its own grid of blocks. */
const PART = 512;

/** Shots kept in hand at once: more than meet anywhere but in rows of them. */
const HELD = 4;

/** `box` of a picture drawn `width` × `height`. */
function readPart(
  picture: CanvasImageSource,
  { width, height }: { width: number; height: number },
  box: Box,
): Uint8ClampedArray {
  const [, context] = createCanvas(box.width, box.height);
  context.drawImage(picture, -box.x, -box.y, width, height);
  return context.getImageData(0, 0, box.width, box.height).data;
}

export const renderPanorama: LayerRenderer<typeof panorama.props> = async (
  input,
  props,
  context,
) => {
  const { scale, status, progress, check } = context;
  if (!props.photos.length) return input;
  const shots = await heldShots(input, props.photos, context, HELD);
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
  await breath();
  check();
  const plan = planPanorama(grays, String(props.layout) as PanoramaLayout);
  if (plan.placed.length < 2) {
    throw new Error(
      'These photos don’t overlap enough to stitch. Pick shots that share about a third of the scene.',
    );
  }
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
      read: async (box) => readPart(await shots.get(index), sizes[index], box),
    }),
  );
  const { gw, gh } = layout;
  const reach = sources.map(() => new Float32Array(gw * gh));
  const colors = sources.map(() => new Float32Array(gw * gh * 3));
  const cells = 64;
  // Down each column first: a sweep goes across, and a column reads few of its shots.
  for (let x = 0; x < gw; x += cells) {
    for (let y = 0; y < gh; y += cells) {
      const box = {
        x,
        y,
        width: Math.min(cells, gw - x),
        height: Math.min(cells, gh - y),
      };
      await onParts(
        sources,
        shotBoxes(layout, sources, box, (px, py) => gridPixel(layout, px, py)),
        (parts) =>
          gridRows(
            layout,
            parts,
            reach,
            colors,
            y,
            y + box.height,
            x,
            x + box.width,
          ),
      );
    }
    await breath();
    check();
  }
  const seams = stitchSeams(layout, full, reach, colors, {
    blend: props.blend,
    crop: props.crop && !warp && !props.fillEdges,
  });
  const { box } = seams;
  const [canvas, target] = createCanvas(box.width, box.height);
  for (let x = 0; x < box.width; x += PART) {
    for (let y = 0; y < box.height; y += PART) {
      const part = {
        x,
        y,
        width: Math.min(PART, box.width - x),
        height: Math.min(PART, box.height - y),
      };
      const image = target.createImageData(part.width, part.height);
      await onParts(
        sources,
        shotBoxes(layout, sources, part, (px, py) => [box.x + px, box.y + py]),
        (parts) => {
          image.data.fill(0);
          stitchRows(layout, parts, seams, part, image.data);
        },
      );
      target.putImageData(image, x, y);
    }
    progress(Math.min(box.width, x + PART), box.width);
    await breath();
    check();
  }
  if (!warp && !props.fillEdges) return canvas;
  let out: Pixels = target.getImageData(0, 0, box.width, box.height);
  if (warp) {
    status('Warping the edges…');
    out = boundaryWarp(out, warp);
  }
  if (props.fillEdges) {
    status('Filling the edges…');
    out = fillEdges(out);
  } else if (props.crop && warp) out = cropToFilled(out);
  const [made, to] = createCanvas(out.width, out.height);
  const image = to.createImageData(out.width, out.height);
  image.data.set(out.data);
  to.putImageData(image, 0, 0);
  return made;
};
