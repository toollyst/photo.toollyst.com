import { createCanvas, withPixels } from '../../render/canvas';
import { fixEyes } from '../../retouch/eyes';
import { fixRedEye } from '../../retouch/red-eye';
import type { LayerRenderer } from '../define';
import type { redEye } from './spec';

export const renderRedEye: LayerRenderer<typeof redEye.props> = (
  input,
  { eyes, area, pupil, darken, type, catchlight },
) => {
  const settings = { pupil, darken, kind: type, catchlight };
  if (eyes.length) {
    // Only what is round each eye is read.
    const { width, height } = input;
    const [canvas, context] = createCanvas(width, height);
    context.drawImage(input, 0, 0);
    const imageAt = (box: { x: number; y: number }, w: number, h: number) =>
      context.getImageData(box.x, box.y, w, h);
    const fixed = fixEyes(
      {
        width,
        height,
        read: (box) => imageAt(box, box.width, box.height).data,
        write(box, data) {
          const image = imageAt(box, box.width, box.height);
          image.data.set(data);
          context.putImageData(image, box.x, box.y);
        },
      },
      eyes,
      settings,
    );
    return fixed ? canvas : input;
  }
  return withPixels(input, (data, width, height) => {
    fixRedEye(
      data,
      width,
      height,
      {
        x: area.x * width,
        y: area.y * height,
        width: area.width * width,
        height: area.height * height,
      },
      settings,
    );
  });
};
