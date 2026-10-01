import { parseAspect } from '../../core/geometry';
import { createCanvas, fillBackground } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { type collage, LAYOUTS } from './spec';

type Source = ImageBitmap | OffscreenCanvas;

/** Draws `image` into the box, filling it (cropping the middle) or fitting it whole. */
function drawInto(
  context: OffscreenCanvasRenderingContext2D,
  image: Source,
  box: { x: number; y: number; w: number; h: number },
  fit: string,
) {
  const scale =
    fit === 'contain'
      ? Math.min(box.w / image.width, box.h / image.height)
      : Math.max(box.w / image.width, box.h / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  context.drawImage(
    image,
    box.x + (box.w - w) / 2,
    box.y + (box.h - h) / 2,
    w,
    h,
  );
}

/** Every photo in one line, each at its own shape, scaled to share a height (or width). */
function joinPhotos(
  input: ImageBitmap,
  props: Parameters<LayerRenderer<typeof collage.props>>[1],
  context: Parameters<LayerRenderer<typeof collage.props>>[2],
  direction: 'row' | 'column',
) {
  const images = [input, ...props.photos.map((id) => context.photo(id))].filter(
    (image): image is ImageBitmap => image !== null,
  );
  const width = props.width * context.scale;
  const gap = (width * props.gap) / 100;
  const pad = (width * props.padding) / 100;
  const inner = width - pad * 2;
  const row = direction === 'row';
  // In a row every photo gets the same height h: widths add up to the room left.
  const sum = images.reduce(
    (total, image) =>
      total + (row ? image.width / image.height : image.height / image.width),
    0,
  );
  const across = row ? (inner - gap * (images.length - 1)) / sum : inner;
  if (across <= 1) throw new Error('The gaps leave no room for photos.');
  const height = row
    ? across + pad * 2
    : pad * 2 +
      gap * (images.length - 1) +
      images.reduce(
        (total, image) => total + (inner * image.height) / image.width,
        0,
      );

  const [canvas, ctx] = createCanvas(width, height);
  fillBackground(ctx, props.background);
  let offset = pad;
  for (const image of images) {
    const w = row ? (across * image.width) / image.height : inner;
    const h = row ? across : (inner * image.height) / image.width;
    const box = row ? { x: offset, y: pad, w, h } : { x: pad, y: offset, w, h };
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(
      box.x,
      box.y,
      box.w,
      box.h,
      (Math.min(w, h) * props.radius) / 100,
    );
    ctx.clip();
    ctx.drawImage(image, box.x, box.y, box.w, box.h);
    ctx.restore();
    offset += (row ? w : h) + gap;
  }
  return canvas;
}

export const renderCollage: LayerRenderer<typeof collage.props> = (
  input,
  props,
  context,
) => {
  const layout = LAYOUTS[props.layout] ?? LAYOUTS['grid-4'];
  if (layout.join) return joinPhotos(input, props, context, layout.join);
  const aspect =
    props.cell === 'photo'
      ? input.width / input.height
      : parseAspect(props.cell) || 1;
  const width = props.width * context.scale;
  const gap = (width * props.gap) / 100;
  const pad = (width * props.padding) / 100;
  const cellW = (width - pad * 2 - gap * (layout.columns - 1)) / layout.columns;
  if (cellW <= 1) throw new Error('The gaps leave no room for photos.');
  const cellH = cellW / aspect;
  const height = pad * 2 + cellH * layout.rows + gap * (layout.rows - 1);

  const [canvas, ctx] = createCanvas(width, height);
  fillBackground(ctx, props.background);
  const radius = (Math.min(cellW, cellH) * props.radius) / 100;
  const images: (Source | null)[] = [
    input,
    ...props.photos.map((id) => context.photo(id)),
  ];

  layout.cells.forEach(([x, y, w, h], i) => {
    const box = {
      x: pad + x * (cellW + gap),
      y: pad + y * (cellH + gap),
      w: w * cellW + (w - 1) * gap,
      h: h * cellH + (h - 1) * gap,
    };
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, radius);
    ctx.clip();
    const image = images[i];
    if (image) {
      drawInto(ctx, image, box, props.fit);
    } else {
      // An empty spot: a quiet placeholder so it's clear a photo goes here.
      ctx.fillStyle = 'rgba(128,128,128,0.18)';
      ctx.fillRect(box.x, box.y, box.w, box.h);
    }
    ctx.restore();
  });
  return canvas;
};
