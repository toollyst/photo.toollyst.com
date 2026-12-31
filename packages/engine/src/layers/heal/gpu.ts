import { gpuRetouching } from '../../render/gpu/paint/retouch';
import {
  closePicture,
  floatsOf,
  pictureOfLevels,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { alphaOf, moved } from '../../render/strokes/retouch';
import { healPatch } from '../../retouch/membrane';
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
 * the picture round the stroke on the CPU (`healPatch`'s membrane, on
 * levels, nothing rounded or clipped) and painted through the brush.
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
      const copied = await floatsOf(device, source);
      closePicture(device, source);
      for (let i = 0; i < copied.length; i++) copied[i] *= 255;
      const healed = healPatch(
        await retouch.read(box),
        { width: box.width, height: box.height, data: copied },
        hole,
      );
      const part = pictureOfLevels(device, healed);
      retouch.paint(box, part, brush.picture);
      closePicture(device, part);
    } finally {
      closePicture(device, brush.picture);
    }
  }
  keep();
  return retouch.painted;
};
