import { decontaminatedPicture } from '../../render/gpu/decontaminate';
import { layerMaskOf } from '../../render/gpu/mask';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { MaskValues } from '../../render/mask/mask';
import type { decontaminate } from './spec';

/*
 * Worker only. Decontaminate Colors on the GPU (`render.ts`): its own mask
 * in floats says where the edge is (`layerMaskOf`), and the whole picture
 * is cleaned along it (`decontaminatedPicture`). With no mask there is no
 * edge: the input as it is.
 */

export const gpuDecontaminate: GpuRenderer<typeof decontaminate.props> = async (
  input,
  props,
  context,
) => {
  if (props.amount <= 0) return input;
  const { device } = context;
  const mask = await layerMaskOf(
    device,
    props as unknown as MaskValues,
    input,
    context.status,
    context,
  );
  if (!mask) return input;
  const out = await decontaminatedPicture(device, input, mask, props.amount);
  closePicture(device, mask);
  return out;
};
