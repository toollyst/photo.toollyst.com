import type { Size, viewAt } from '@photo/engine';

type Surface = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** Draws a picture of `frame` through the view on a canvas of `size`: panned, zoomed, turned, and covered by the color it fades with. */
export function throughView(
  context: Surface,
  state: ReturnType<typeof viewAt>,
  {
    frame,
    size,
    fadeColor,
    draw,
  }: {
    frame: Size;
    size: Size;
    fadeColor: string;
    /** Draws the picture, in the frame's own pixels. */
    draw: () => void;
  },
) {
  context.fillStyle = '#000000';
  context.fillRect(0, 0, size.width, size.height);
  // The view's middle, moved, seen larger and turned, fills the video.
  const scale = state.scale / 100;
  context.translate(size.width / 2, size.height / 2);
  context.rotate((state.rotation * Math.PI) / 180);
  context.scale(
    (scale * size.width) / frame.width,
    (scale * size.height) / frame.height,
  );
  context.translate(
    -(0.5 + state.x) * frame.width,
    -(0.5 + state.y) * frame.height,
  );
  context.imageSmoothingQuality = 'high';
  draw();
  context.setTransform(1, 0, 0, 1, 0, 0);
  if (state.cover > 0) {
    context.globalAlpha = Math.min(1, state.cover);
    context.fillStyle = fadeColor;
    context.fillRect(0, 0, size.width, size.height);
    context.globalAlpha = 1;
  }
}
