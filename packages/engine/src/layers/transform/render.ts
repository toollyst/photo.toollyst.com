import { createCanvas, fillBackground } from '../../render/canvas';
import { fillEdges } from '../../stack/fill-edges';
import type { LayerRenderer } from '../define';
import type { transform } from './spec';

type Source = ImageBitmap | OffscreenCanvas;

function turn(
  input: Source,
  degrees: number,
  flipH: boolean,
  flipV: boolean,
): Source {
  if (!degrees && !flipH && !flipV) return input;
  const sideways = degrees === 90 || degrees === 270;
  const width = sideways ? input.height : input.width;
  const height = sideways ? input.width : input.height;
  const [canvas, context] = createCanvas(width, height);
  context.translate(width / 2, height / 2);
  context.rotate((degrees * Math.PI) / 180);
  context.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  context.drawImage(input, -input.width / 2, -input.height / 2);
  return canvas;
}

function straighten(
  input: Source,
  degrees: number,
  edges: string,
  background: string,
): OffscreenCanvas {
  const theta = (degrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(theta));
  const sin = Math.abs(Math.sin(theta));
  const { width: w, height: h } = input;
  let width: number;
  let height: number;
  if (edges !== 'crop') {
    width = w * cos + h * sin;
    height = w * sin + h * cos;
  } else {
    // The largest upright rect with the same shape inside the tilted image.
    const scale = Math.min(w / (w * cos + h * sin), h / (w * sin + h * cos));
    width = w * scale;
    height = h * scale;
  }
  const [canvas, context] = createCanvas(width, height);
  if (edges === 'expand') fillBackground(context, background);
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(theta);
  context.drawImage(input, -w / 2, -h / 2);
  return canvas;
}

/** Alpha under which a corner pixel is outside the picture, to fill. */
const OUTSIDE = 250;

/**
 * The straightened picture grown with its corners filled from it (as
 * Photoshop's content-aware straightening does): where the turned picture
 * doesn't reach, worked out with a plain white sheet turned the same way,
 * so the picture's own clear stays.
 */
function filled(turned: Source, degrees: number): OffscreenCanvas {
  const grown = straighten(turned, degrees, 'fill', 'transparent');
  const [sheet, sheetContext] = createCanvas(turned.width, turned.height);
  sheetContext.fillStyle = '#ffffff';
  sheetContext.fillRect(0, 0, sheet.width, sheet.height);
  const covered = straighten(sheet, degrees, 'fill', 'transparent');
  const { width, height } = grown;
  const reach = covered
    .getContext('2d')
    ?.getImageData(0, 0, width, height).data;
  const context = grown.getContext('2d');
  if (!reach || !context) return grown;
  const hole = new Uint8Array(width * height);
  for (let p = 0; p < hole.length; p++) {
    hole[p] = reach[p * 4 + 3] < OUTSIDE ? 1 : 0;
  }
  const image = context.getImageData(0, 0, width, height);
  const out = fillEdges({ width, height, data: image.data }, hole);
  image.data.set(out.data);
  context.putImageData(image, 0, 0);
  return grown;
}

export const renderTransform: LayerRenderer<typeof transform.props> = (
  input,
  props,
  context,
) => {
  const turned = turn(input, Number(props.rotate), props.flipH, props.flipV);
  if (!props.angle) return turned;
  if (props.edges === 'fill') {
    context.status('Filling the corners…');
    return filled(turned, props.angle);
  }
  return straighten(turned, props.angle, props.edges, props.background);
};
