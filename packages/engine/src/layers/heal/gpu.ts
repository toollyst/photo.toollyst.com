import { healedPicture } from '../../render/gpu/membrane';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { gpuRetouching } from '../../render/gpu/retouch';
import { alphaOf, moved } from '../../render/retouch';
import { clipBox } from '../../retouch/pixels';
import { spotOffset } from '../../retouch/spot';
import { brushPixels } from '../../retouch/strokes';
import { EDGE, FAINT, SEARCH } from './reach';
import { heal } from './spec';

/*
 * Worker only. The healing brush on the GPU (`render.ts`): what a stroke
 * copies is read on the GPU as the clone stamp reads it (or, for spot
 * healing, from the place around it whose surroundings look most alike,
 * `spotOffset`, judged on unrounded levels); its texture is bent to meet
 * the picture round the stroke (`render/gpu/membrane.ts`, nothing rounded
 * or clipped) and painted through the brush.
 */
export const gpuHeal: GpuRenderer<typeof heal.props> = async (
  input,
  props,
  { device, under },
) => {
  const { width, height } = input;
  const { retouch, strokes, keep } = gpuRetouching(
    'heal',
    heal.props,
    props,
    device,
    input,
    under,
  );
  const plane = { top: props.planeTop, bottom: props.planeBottom };
  for (const stroke of strokes) {
    const box = retouch.boxOf(stroke, EDGE);
    if (!box) continue;
    const brush = retouch.coverage(stroke, box);
    try {
      if (stroke.erase) {
        retouch.erase(box, brush.picture);
        continue;
      }
      // The faintest edge of a soft brush shows nothing: it counts as the
      // ring whose color the healing meets.
      const hole = alphaOf(brush.canvas, FAINT);
      let source = retouch.copied(stroke, box, plane);
      if (!source) {
        // Spot healing: look around the stroke for a source.
        const size = Math.max(1, brushPixels(stroke, width, height));
        const room = Math.ceil(size * SEARCH);
        const area = clipBox(
          {
            x: box.x - room,
            y: box.y - room,
            width: box.width + 2 * room,
            height: box.height + 2 * room,
          },
          width,
          height,
        );
        if (!area) continue;
        const around = new Uint8Array(area.width * area.height);
        for (let y = 0; y < box.height; y++) {
          const row = (y + box.y - area.y) * area.width + (box.x - area.x);
          around.set(hole.subarray(y * box.width, (y + 1) * box.width), row);
        }
        const shift = spotOffset(await retouch.read(area), around, size);
        if (!shift) continue;
        source = retouch.shown(moved(box, shift));
      }
      const met = retouch.shown(box);
      const healed = await healedPicture(device, met, source, hole);
      closePicture(device, met);
      closePicture(device, source);
      retouch.paint(box, healed, brush.picture);
      closePicture(device, healed);
    } finally {
      closePicture(device, brush.picture);
    }
  }
  keep();
  return retouch.painted;
};
