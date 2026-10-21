import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { levels } from './spec';

/** The values below which and above which `clip` of the pixels fall. */
function range(histogram: Uint32Array, total: number, clip: number) {
  const limit = (total * clip) / 100;
  let low = 0;
  for (let seen = 0; low < 255; low++) {
    seen += histogram[low];
    if (seen > limit) break;
  }
  let high = 255;
  for (let seen = 0; high > 0; high--) {
    seen += histogram[high];
    if (seen > limit) break;
  }
  return high > low ? [low, high] : [0, 255];
}

export const renderLevels: LayerRenderer<typeof levels.props> = (
  input,
  props,
) => {
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const total = data.length / 4;

  let bounds: [number, number][];
  if (props.auto) {
    const histograms = [0, 1, 2, 3].map(() => new Uint32Array(256));
    for (let i = 0; i < data.length; i += 4) {
      histograms[0][data[i]]++;
      histograms[1][data[i + 1]]++;
      histograms[2][data[i + 2]]++;
      const luma =
        (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) | 0;
      histograms[3][luma]++;
    }
    if (props.perChannel) {
      bounds = [0, 1, 2].map(
        (c) => range(histograms[c], total, props.clip) as [number, number],
      );
    } else {
      const shared = range(histograms[3], total, props.clip) as [
        number,
        number,
      ];
      bounds = [shared, shared, shared];
    }
  } else {
    const manual: [number, number] = [
      props.black,
      Math.max(props.black + 1, props.white),
    ];
    bounds = [manual, manual, manual];
  }

  const [low, high] = [props.outputBlack, props.outputWhite];
  const tables = bounds.map(([from, to]) => {
    const table = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
      table[v] = low + (high - low) * t ** (1 / props.gamma);
    }
    return table;
  });
  for (let i = 0; i < data.length; i += 4) {
    data[i] = tables[0][data[i]];
    data[i + 1] = tables[1][data[i + 1]];
    data[i + 2] = tables[2][data[i + 2]];
  }
  context.putImageData(image, 0, 0);
  return canvas;
};
