import { drawnBoxOf } from '../../render/gpu/bounds';
import { emptyPicture } from '../../render/gpu/empty';
import {
  holeOfMask,
  layerMaskOf,
  maskAlphaIn,
  shiftedMask,
} from '../../render/gpu/mask';
import { healedPicture } from '../../render/gpu/membrane';
import { brushOfAlpha, GpuRetouch } from '../../render/gpu/paint/retouch';
import { gpuFill } from '../../render/gpu/patch-match';
import { closePicture, type Picture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { MaskValues } from '../../render/mask/mask';
import {
  alongPlane,
  aroundHole,
  holeOf,
  landedHole,
  movedArea,
  PATCHED,
  patchOffset,
} from '../../retouch/patch-area';
import { type PixelBox, valuesIn } from '../../retouch/pixels';
import type { PropsOf } from '../../schema';
import type { patch } from './spec';

/*
 * Worker only. Patch and Content-Aware Move on the GPU (`render.ts`): the
 * area is the layer's mask in floats (`gpuMaskOf`), planned as the 8-bit
 * layer plans it but in the box it is drawn in alone
 * (`retouch/patch-area.ts`): its alpha stays on the GPU, where it is
 * patched is read a byte a pixel; along a plane its alpha is read, moved on
 * the CPU. The picture is read where it lands on the GPU, shifted or along
 * the plane, and bent to meet it (`render/gpu/membrane.ts`); where it was
 * moved from is filled as Content-Aware Fill fills
 * (`render/gpu/patch-match.ts`). Each part is painted through the area's
 * alpha.
 */

type Props = PropsOf<typeof patch.props>;

/** The area moved along the plane of `props`, its alpha read off the GPU; null on the picture itself, and for a plane that can't be seen. */
async function areaAlong(device: GPUDevice, mask: Picture, props: Props) {
  if (!alongPlane(props)) return null;
  const box = await drawnBoxOf(device, mask);
  if (!box) return null;
  const values = await maskAlphaIn(device, mask, box, box);
  for (let i = 0; i < values.length; i++) values[i] *= 255;
  return movedArea({ box, values }, mask.width, mask.height, props);
}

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
  const area = mask && (await holeOfMask(device, mask, PATCHED));
  if (!area) {
    if (mask) closePicture(device, mask);
    return retouch.painted;
  }
  // Where it was, to fill, and where it lands: along the plane, or shifted.
  const { moving, dx, dy, take } = patchOffset(props, width, height);
  const around = props.mode === 'move' && aroundHole(area, width, height);
  const along = await areaAlong(device, mask, props);
  const shift = moving && !along ? { x: dx, y: dy } : { x: 0, y: 0 };
  const landed = landedHole(
    along
      ? { ...along.landing, values: holeOf(along.landing.values) }
      : {
          box: {
            ...area.box,
            x: area.box.x + shift.x,
            y: area.box.y + shift.y,
          },
          values: area.values,
        },
    width,
    height,
  );
  // Each painted through the area's alpha: only the patch, fading in at the
  // mask's soft edge. The mask is let go before anything as large is made.
  const wasThere = around && shiftedMask(device, mask, area.box);
  const lands =
    landed &&
    (along
      ? brushOfAlpha(
          device,
          valuesIn(along.landing, landed.box),
          landed.box.width,
          landed.box.height,
        )
      : shiftedMask(device, mask, landed.box, shift));
  closePicture(device, mask);
  const paint = (box: PixelBox, part: Picture, brush: Picture) => {
    retouch.paint(box, part, brush);
    closePicture(device, brush);
    closePicture(device, part);
  };
  // What the landed patch meets: the picture, filled where it was moved from.
  if (around && wasThere) {
    status('Filling where it was…');
    const seen = retouch.shown(around, false);
    const filled = gpuFill(
      device,
      seen,
      {
        ...area.box,
        x: area.box.x - around.x,
        y: area.box.y - around.y,
      },
      area.values,
      undefined,
      { ...around, x: 0, y: 0 },
      props.seed,
    );
    closePicture(device, seen);
    paint(area.box, filled, wasThere);
  }
  if (!landed || !lands) return retouch.painted;
  const { box, values: hole } = landed;
  const copied =
    (along
      ? retouch.moved(box, along.mover, false)
      : retouch.shown(
          { ...box, x: box.x + take.dx, y: box.y + take.dy },
          false,
        )) ?? emptyPicture(device, box.width, box.height);
  if (props.adapt === 'copy') {
    paint(box, copied, lands);
    return retouch.painted;
  }
  const met = retouch.shown(box);
  const healed = await healedPicture(device, met, copied, hole);
  closePicture(device, met);
  closePicture(device, copied);
  paint(box, healed, lands);
  return retouch.painted;
};
