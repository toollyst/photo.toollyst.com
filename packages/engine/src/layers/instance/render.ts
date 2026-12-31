import {
  AROUND,
  copiedBox,
  slicedBox,
  slicedScale,
  uprightBox,
} from '../../core/area/copy-box';
import { trimBox } from '../../core/pixels/trim';
import { placementBox } from '../../core/place/geometry';
import { nineSliceCells, type SliceCell } from '../../core/place/nine-slice';
import { isDistorted, isWholeFrame } from '../../core/place/placement';
import type { Placement, Rect, Size } from '../../core/types';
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
  drawn: ImageBitmap | OffscreenCanvas,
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

/** The same of a copy that has its original's box: only what is there is stretched, its outline and shadow past the box as they were. */
function slicedCopy(
  drawn: ImageBitmap,
  { placement, source, slices }: Copy,
  image: Size,
): OffscreenCanvas | null {
  const upright = uprightBox(source, image, AROUND);
  if (!upright) return null;
  const picture = drawPlaced(drawn, upright.box, upright.size);
  const { width, height } = picture;
  const part = trimBox(
    (
      picture.getContext('2d') as OffscreenCanvasRenderingContext2D
    ).getImageData(0, 0, width, height).data,
    width,
    height,
    'clear',
    { top: true, bottom: true, left: true, right: true },
  );
  if (!part) return null;
  const scale = slicedScale(part, upright, placement, image);
  const made = sliced(picture, slices, {
    width: width * scale.x,
    height: height * scale.y,
  });
  if (!made) return null;
  const box = isDistorted(placement)
    ? placement
    : slicedBox(part, scale, upright, placement, image);
  return box && drawPlaced(made, box, image);
}

type Copy = { placement: Placement; source: Placement; slices: Rect };

/** A copy's picture in its box; null for nothing. */
function placedCopy(
  drawn: ImageBitmap,
  copy: Copy,
  image: Size,
): OffscreenCanvas | null {
  const whole = copiedBox(copy.placement, copy.source, image);
  if (whole) return drawPlaced(drawn, whole, image);
  const upright = uprightBox(copy.source, image);
  return (
    upright &&
    drawPlaced(
      drawPlaced(drawn, upright.box, upright.size),
      copy.placement,
      image,
    )
  );
}

export const renderInstance: LayerRenderer<typeof instance.props> = async (
  input,
  props,
  context,
) => {
  if (!props.of) throw new Error('This instance draws no layer.');
  const drawn = await context.layer(props.of);
  if (!drawn) throw new Error('The layer this instance draws is gone.');
  if (isWholeFrame(props.placement) && isWholeFrame(props.source)) return drawn;
  try {
    let made: OffscreenCanvas | null;
    if (!props.nineSlice) made = placedCopy(drawn, props, input);
    else if (isWholeFrame(props.source)) {
      const picture = sliced(
        drawn,
        props.slices,
        placementBox(props.placement, input),
      );
      made = picture && drawPlaced(picture, props.placement, input);
    } else made = slicedCopy(drawn, props, input);
    return toBitmap(made ?? createCanvas(input.width, input.height)[0]);
  } finally {
    letGoOf(drawn);
  }
};
