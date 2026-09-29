import { createCanvas } from '../../render/canvas';
import { seededRandom } from '../../render/random';
import type { LayerRenderer } from '../define';
import type { glitch } from './spec';

export const renderGlitch: LayerRenderer<typeof glitch.props> = (
  input,
  props,
) => {
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);

  // Red slides one way, blue the other.
  const shift = Math.round((width * props.split) / 100);
  if (shift) {
    const source = context.getImageData(0, 0, width, height);
    const out = context.createImageData(width, height);
    const s = source.data;
    const o = out.data;
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const i = (row + x) * 4;
        const red = (row + Math.min(width - 1, x + shift)) * 4;
        const blue = (row + Math.max(0, x - shift)) * 4;
        o[i] = s[red];
        o[i + 1] = s[i + 1];
        o[i + 2] = s[blue + 2];
        o[i + 3] = s[i + 3];
      }
    }
    context.putImageData(out, 0, 0);
  }

  // Torn slices: copy random bands sideways.
  const next = seededRandom(props.seed);
  const tear = (width * props.tear) / 100;
  if (props.slices && tear) {
    const [copy, copyContext] = createCanvas(width, height);
    copyContext.drawImage(canvas, 0, 0);
    for (let i = 0; i < props.slices; i++) {
      const y = Math.floor(next() * height);
      const h = Math.max(1, Math.floor(next() * height * 0.06));
      const dx = Math.round((next() * 2 - 1) * tear);
      context.drawImage(copy, 0, y, width, h, dx, y, width, h);
    }
  }

  if (props.scanlines) {
    const gap = Math.max(2, Math.round(height / 360));
    context.fillStyle = `rgba(0,0,0,${(props.scanlines / 100) * 0.45})`;
    for (let y = 0; y < height; y += gap * 2) {
      context.fillRect(0, y, width, gap);
    }
  }
  return canvas;
};
