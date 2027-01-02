import {
  byteOfLinear,
  linearOfOklab,
  oklabOf,
  toLinear,
} from '../../core/color/color-space';
import { curveTable, parametricTable } from '../../core/color/curve';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { curve } from './spec';

/** The curves, with the colors so much of the way from as strong as each channel's own curve makes them. */
function refined(
  data: Uint8ClampedArray,
  full: readonly (readonly number[] | Uint8ClampedArray)[],
  own: readonly (readonly number[] | Uint8ClampedArray)[],
  way: number,
) {
  const [a, b] = [
    [0, 0, 0],
    [0, 0, 0],
  ];
  const out = [0, 0, 0];
  const labOf = (tables: typeof full, i: number, lab: number[]) =>
    oklabOf(
      toLinear(tables[0][data[i]] / 255),
      toLinear(tables[1][data[i + 1]] / 255),
      toLinear(tables[2][data[i + 2]] / 255),
      lab,
    );
  for (let i = 0; i < data.length; i += 4) {
    labOf(full, i, a);
    labOf(own, i, b);
    linearOfOklab(
      a[0],
      b[1] + (a[1] - b[1]) * way,
      b[2] + (a[2] - b[2]) * way,
      out,
    );
    for (let c = 0; c < 3; c++) {
      data[i + c] = byteOfLinear(Math.min(1, Math.max(0, out[c])));
    }
  }
}

export const renderCurve: LayerRenderer<typeof curve.props> = (
  input,
  props,
) => {
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const { rgb, red, green, blue } = props.curve;
  const master = curveTable(rgb, props.free);
  const parametric = parametricTable({
    shadows: props.shadows,
    darks: props.darks,
    lights: props.lights,
    highlights: props.highlights,
    splits: [props.splitShadows, props.splitMidtones, props.splitHighlights],
  });
  // The parametric curve first, each channel's own curve, then the one
  // for all of them.
  const tables = [red, green, blue].map((points) => {
    const own = curveTable(points, props.free);
    return parametric.map((v) => master[own[v]]);
  });
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const [r, g, b] = tables;
  if (props.refine < 100) {
    const own = [red, green, blue].map((points) =>
      curveTable(points, props.free),
    );
    refined(data, tables, own, props.refine / 100);
    context.putImageData(image, 0, 0);
    return canvas;
  }
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r[data[i]];
    data[i + 1] = g[data[i + 1]];
    data[i + 2] = b[data[i + 2]];
  }
  context.putImageData(image, 0, 0);
  return canvas;
};
