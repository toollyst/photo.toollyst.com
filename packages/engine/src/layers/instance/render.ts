import { placementBox } from '../../core/geometry';
import { nineSliceCells, type SliceCell } from '../../core/nine-slice';
import { isWholeFrame } from '../../core/placement';
import { trimBox } from '../../core/trim';
import type { Rect } from '../../core/types';
import { letGoOf } from '../../render/cache';
import { createCanvas, toBitmap } from '../../render/canvas';
import { drawPlaced } from '../../render/placed';
import type { LayerRenderer } from '../define';
import type { instance } from './spec';

/**
 * What the original drew, at the placement's scale with 9-slice guides:
 * placed at that size it scales no more, so its corners keep theirs.
 */
function sliced(
  drawn: ImageBitmap,
  guides: Rect,
  size: { width: number; height: number },
): OffscreenCanvas | null {
  const [canvas, context] = createCanvas(drawn.width, drawn.height);
  context.drawImage(drawn, 0, 0);
  const part = trimBox(
    context.getImageData(0, 0, drawn.width, drawn.height).data,
    drawn.width,
    drawn.height,
    'clear',
    { top: true, bottom: true, left: true, right: true },
  );
  const [out, outContext] = createCanvas(
    Math.abs(size.width),
    Math.abs(size.height),
  );
  const cells: SliceCell[] = nineSliceCells(
    part ?? { x: 0, y: 0, width: drawn.width, height: drawn.height },
    guides,
    { x: out.width / drawn.width, y: out.height / drawn.height },
  );
  if (!cells.length) return null;
  outContext.imageSmoothingQuality = 'high';
  for (const { from, to } of cells) {
    outContext.drawImage(
      canvas,
      from.x,
      from.y,
      from.width,
      from.height,
      to.x,
      to.y,
      to.width,
      to.height,
    );
  }
  return out;
}

export const renderInstance: LayerRenderer<typeof instance.props> = async (
  input,
  props,
  context,
) => {
  if (!props.of) throw new Error('This instance draws no layer.');
  const drawn = await context.layer(props.of);
  if (!drawn) throw new Error('The layer this instance draws is gone.');
  if (isWholeFrame(props.placement)) return drawn;
  try {
    const picture = props.nineSlice
      ? sliced(drawn, props.slices, placementBox(props.placement, input))
      : drawn;
    if (!picture) return toBitmap(createCanvas(input.width, input.height)[0]);
    return toBitmap(drawPlaced(picture, props.placement, input));
  } finally {
    letGoOf(drawn);
  }
};
