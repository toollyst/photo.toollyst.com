import { applyAffine } from '../../core/affine';
import { type RepeatSettings, repeatMaps } from '../../core/repeat';
import { blendPictures } from '../../render/gpu/blend';
import { drawnBoxOf } from '../../render/gpu/bounds';
import { emptyPicture } from '../../render/gpu/empty';
import { windowOf } from '../../render/gpu/gather';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { mappedPicture } from '../../render/gpu/resample';
import type { repeat } from './spec';

/*
 * Worker only. Repeat on the GPU (`render.ts`): what is drawn below it on
 * its layer, only the box around it, again through each copy's map
 * (`repeatMaps`), each copy read bicubically (`mappedPicture`, the
 * original's own copy unchanged) and laid over the copies before it, in
 * floats.
 */
export const gpuRepeat: GpuRenderer<typeof repeat.props> = async (
  input,
  props,
  { device },
) => {
  const box = await drawnBoxOf(device, input);
  if (!box) return input;
  const part = windowOf(device, input, box.x, box.y, box.width, box.height);
  let out = emptyPicture(device, input.width, input.height);
  for (const map of repeatMaps(props as RepeatSettings, input, box)) {
    const copy = mappedPicture(
      device,
      part,
      (s, t) => applyAffine(map, box.x + s * box.width, box.y + t * box.height),
      input,
      null,
      'bicubic',
    );
    const next = blendPictures(device, out, copy, 100, 'source-over', true);
    closePicture(device, out);
    closePicture(device, copy);
    out = next;
  }
  closePicture(device, part);
  return out;
};
