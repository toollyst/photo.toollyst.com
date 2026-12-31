import { layerMaskOf, maskAlphaOf } from '../../render/gpu/mask';
import { brushOfAlpha, GpuRetouch } from '../../render/gpu/paint/retouch';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfLevels,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { MaskValues } from '../../render/mask/mask';
import { healPatch } from '../../retouch/membrane';
import {
  alphaIn,
  areaIn,
  filledBox,
  landedBox,
  patchPlan,
} from '../../retouch/patch-area';
import { inpaint } from '../../retouch/patch-match';
import { mixed, type PixelBox } from '../../retouch/pixels';
import { removed } from '../inpaint/gpu';
import { modelParts } from '../inpaint/parts';
import type { patch } from './spec';

/*
 * Worker only. Patch and Content-Aware Move on the GPU (`render.ts`): the
 * area is the layer's mask in floats (`gpuMaskOf`), planned as the 8-bit
 * layer plans it (`retouch/patch-area.ts`); the picture is read where it
 * lands on the GPU, shifted or along the plane, and healed to meet it, or
 * filled where it was moved from, on the CPU on unrounded levels
 * (`healPatch`, `inpaint`) or by the remove model; each part painted
 * through the area's alpha.
 */

export const gpuPatch: GpuRenderer<typeof patch.props> = async (
  input,
  props,
  context,
) => {
  const { device, under, status } = context;
  const { width, height } = input;
  const retouch = new GpuRetouch(device, input, props.sample, under);
  const mask = await layerMaskOf(
    device,
    props as unknown as MaskValues,
    input,
    status,
    context,
  );
  if (!mask) return retouch.painted;
  const area = areaIn(await maskAlphaOf(device, mask), width, height);
  closePicture(device, mask);
  if (!area) return retouch.painted;
  const { landing, take, mover } = patchPlan(area, width, height, props);
  /** `part` painted into `box` through `alpha` (the box's part of an area). */
  const paint = (box: PixelBox, part: Picture, alpha: Float32Array) => {
    const brush = brushOfAlpha(device, alpha, box.width, box.height);
    retouch.paint(box, part, brush);
    closePicture(device, brush);
    closePicture(device, part);
  };
  // What the landed patch meets: the picture, filled where it was moved from.
  const spare = (props.spare / 100) * Math.min(width, height);
  const moved =
    props.mode === 'move' &&
    filledBox(
      area,
      { width, height },
      spare,
      props.fill === 'model' ? 0 : undefined,
    );
  if (moved && props.fill === 'model') {
    const { hole, shown, box } = moved;
    const all = new Uint8Array(width * height);
    for (let y = 0; y < box.height; y++) {
      const row = hole.subarray(y * box.width, (y + 1) * box.width);
      all.set(row, (y + box.y) * width + box.x);
    }
    for (const part of modelParts(all, width, height, box)) {
      const { area: on, own } = part;
      const made = await removed(device, retouch, on, own, status);
      const alpha = alphaIn({ alpha: shown, box }, on);
      for (let i = 0; i < alpha.length; i++) if (!own[i]) alpha[i] = 0;
      paint(on, made, alpha);
    }
  } else if (moved) {
    status('Filling where it was…');
    const { hole, shown, box } = moved;
    const filled = inpaint(await retouch.read(box, false), hole, {
      seed: props.seed,
    });
    paint(box, pictureOfLevels(device, filled), shown);
  }
  const landed = landedBox(landing, width, height);
  if (!landed) return retouch.painted;
  const { hole, alpha, box } = landed;
  const source = mover
    ? retouch.moved(box, mover, false)
    : retouch.shown({ ...box, x: box.x + take.dx, y: box.y + take.dy }, false);
  // Only the patch, fading in at the mask's soft edge.
  if (props.adapt === 'copy' || props.match <= 0) {
    if (source) paint(box, source, alpha);
    return retouch.painted;
  }
  const data = new Float32Array(box.width * box.height * 4);
  if (source) {
    data.set(await floatsOf(device, source));
    closePicture(device, source);
    for (let i = 0; i < data.length; i++) data[i] *= 255;
  }
  const copied = { width: box.width, height: box.height, data };
  const healed = mixed(
    copied,
    healPatch(await retouch.read(box), copied, hole),
    props.match / 100,
  );
  paint(box, pictureOfLevels(device, healed), alpha);
  return retouch.painted;
};
