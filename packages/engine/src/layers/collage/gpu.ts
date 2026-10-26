import { createCanvas } from '../../render/canvas';
import { rgbaOf } from '../../render/gpu/color';
import { TEXTURE } from '../../render/gpu/flags';
import { windowOf } from '../../render/gpu/gather';
import { pictureOfPhoto } from '../../render/gpu/other-photo';
import {
  closePicture,
  newPicture,
  type PictureBox,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { mappedPicture } from '../../render/gpu/resample';
import { fillBackground, MOST_CELLS, mixCell } from './mix';
import { type CollageCell, collagePlan, PLACEHOLDER } from './plan';
import { type collage, collageSize } from './spec';

/*
 * Worker only. Collage on the GPU (`render.ts`): each photo drawn to its
 * place through `resample.ts`'s mesh (halves where it shrinks, bicubic
 * where it doesn't, as a canvas's high-quality drawing), shown through
 * its cell's rounded shape (drawn by the canvas: its coverage, as the
 * 8-bit collage clips to it) over the background, mixed in floats
 * (`mix.ts`). Only the pixels round each cell are drawn and mixed: its
 * shape covers nothing past them. Each cell is mixed straight into the
 * collage; where no cell's pixels meet another's (any gap), what is under
 * a cell is the background, never read back, and every shape is drawn at
 * once.
 */

/** The whole pixels round a cell's box, a pixel past it each way, on a `size` canvas. */
export function regionOf(
  { box }: CollageCell,
  size: { width: number; height: number },
): PictureBox | null {
  const x = Math.max(0, Math.floor(box.x) - 1);
  const y = Math.max(0, Math.floor(box.y) - 1);
  const right = Math.min(size.width, Math.ceil(box.x + box.w) + 1);
  const bottom = Math.min(size.height, Math.ceil(box.y + box.h) + 1);
  if (right <= x || bottom <= y) return null;
  return { x, y, width: right - x, height: bottom - y };
}

/** Whether no two of `regions` share a pixel. */
export function regionsApart(regions: PictureBox[]): boolean {
  return regions.every((a, i) =>
    regions
      .slice(i + 1)
      .every(
        (b) =>
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y,
      ),
  );
}

export const gpuCollage: GpuRenderer<typeof collage.props> = async (
  input,
  props,
  context,
) => {
  const { device } = context;
  const images = [
    input,
    ...(await Promise.all(
      props.photos.map((id) => pictureOfPhoto(context.photo, id)),
    )),
  ];
  const plan = collagePlan(images, props, context.scale);
  const size = collageSize(plan);
  const background = rgbaOf(props.background);
  const cells = plan.cells.flatMap((cell) => {
    const region = regionOf(cell, size);
    return region ? [{ cell, region }] : [];
  });
  const apart =
    cells.length <= MOST_CELLS && regionsApart(cells.map((c) => c.region));
  const out = newPicture(device, size.width, size.height);
  fillBackground(
    device,
    out,
    background,
    apart ? cells.map((c) => c.region) : [],
  );
  // The shapes drawn on a canvas the collage's size (a canvas draws an
  // edge by its size), kept in 8 bits as the canvas holds them: all at
  // once when apart, else each in turn over its own region.
  const [canvas, drawing] = createCanvas(size.width, size.height);
  drawing.fillStyle = '#ffffff';
  const shapes = device.createTexture({
    size: [size.width, size.height],
    format: 'rgba8unorm',
    usage:
      TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST | TEXTURE.RENDER_ATTACHMENT,
  });
  const drawShape = ({ box, radius }: CollageCell) => {
    drawing.beginPath();
    drawing.roundRect(box.x, box.y, box.w, box.h, radius);
    drawing.fill();
  };
  const upload = (region: PictureBox) =>
    device.queue.copyExternalImageToTexture(
      { source: canvas, origin: { x: region.x, y: region.y } },
      {
        texture: shapes,
        origin: { x: region.x, y: region.y },
        premultipliedAlpha: false,
      },
      [region.width, region.height],
    );
  try {
    if (apart) {
      for (const { cell } of cells) drawShape(cell);
      upload({ x: 0, y: 0, ...size });
    }
    for (const { cell, region } of cells) {
      if (!apart) {
        drawing.clearRect(0, 0, size.width, size.height);
        drawShape(cell);
        upload(region);
      }
      const picture = cell.image === null ? null : images[cell.image];
      const { drawn } = cell;
      const top =
        picture && drawn
          ? mappedPicture(
              device,
              picture,
              (s, t) => [
                drawn.x - region.x + s * drawn.w,
                drawn.y - region.y + t * drawn.h,
              ],
              region,
              null,
              'bicubic',
            )
          : null;
      const below = apart
        ? null
        : windowOf(
            device,
            out,
            region.x,
            region.y,
            region.width,
            region.height,
          );
      mixCell(device, out, shapes, {
        region,
        top: top ?? PLACEHOLDER,
        below,
        background,
      });
      if (top) closePicture(device, top);
      if (below) closePicture(device, below);
    }
  } finally {
    canvas.width = 0;
    shapes.destroy();
  }
  return out;
};
