import type { GradientStyle, LayerStyle } from '../layers/style';
import type { Alpha } from '../style/alpha';
import { bevelMasks, satinMask } from '../style/bevel';
import {
  dropShadowMask,
  innerGlowMask,
  innerShadowMask,
  outerGlowMask,
  strokeMasks,
  styleReach,
} from '../style/effects';
import { createCanvas } from './canvas';
import { drawnBox } from './drawn';
import { fieldCanvas } from './gradient-field';
import { builtInTile, patternPaint } from './pattern';

/*
 * Worker only. A layer's style drawn from what is on it, as Photoshop
 * stacks the effects: the drop shadow, the outer glow and an outside
 * stroke under the content; the gradient overlay, the color overlay,
 * satin, the inner glow, the inner shadow and an inside stroke on it,
 * never past its edges; bevel & emboss's light and shade over all. Where each
 * shows is `style/effects.ts`; here they get their color and are stacked.
 * Only the box around what is drawn, grown by the style's reach, is read.
 */

type Window = { x: number; y: number; width: number; height: number };

function rgb(color: string): [number, number, number] {
  const n = Number.parseInt(color.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `mask` in `color` on a canvas of its own. */
function colored(mask: Alpha, color: string): OffscreenCanvas {
  const [canvas, context] = createCanvas(mask.width, mask.height);
  const image = context.createImageData(mask.width, mask.height);
  const [r, g, b] = rgb(color);
  for (let i = 0; i < mask.data.length; i++) {
    const at = i * 4;
    image.data[at] = r;
    image.data[at + 1] = g;
    image.data[at + 2] = b;
    image.data[at + 3] = mask.data[i];
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function draw(
  context: OffscreenCanvasRenderingContext2D,
  source: OffscreenCanvas,
  opacity: number,
  operation: GlobalCompositeOperation,
) {
  context.globalAlpha = opacity / 100;
  context.globalCompositeOperation = operation;
  context.drawImage(source, 0, 0);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
}

/** A gradient overlay's paint over `box` (what is drawn, in the canvas's pixels). */
function gradientPaint(
  context: OffscreenCanvasRenderingContext2D,
  box: Window,
  gradient: GradientStyle,
): CanvasGradient | CanvasPattern {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const scale = gradient.scale / 100;
  const [first, last] = gradient.reverse
    ? [gradient.to, gradient.from]
    : [gradient.from, gradient.to];
  if (gradient.style === 'radial') {
    const radius = (Math.hypot(box.width, box.height) / 2) * scale;
    const paint = context.createRadialGradient(cx, cy, 0, cx, cy, radius);
    paint.addColorStop(0, first);
    paint.addColorStop(1, last);
    return paint;
  }
  const radians = (gradient.angle * Math.PI) / 180;
  const dx = Math.cos(radians);
  const dy = -Math.sin(radians);
  if (gradient.style === 'angle' || gradient.style === 'diamond') {
    // Drawn once over the canvas, from the box's middle.
    const field = fieldCanvas(
      context.canvas.width,
      context.canvas.height,
      {
        shape: gradient.style,
        cx,
        cy,
        direction: Math.atan2(dy, dx),
        length: (Math.hypot(box.width, box.height) / 2) * scale,
      },
      [
        { at: 0, color: first },
        { at: 1, color: last },
      ],
    );
    const pattern = context.createPattern(field, 'no-repeat');
    if (pattern) return pattern;
  }
  // Long enough to cross the box along the angle.
  const half =
    ((Math.abs(box.width * dx) + Math.abs(box.height * dy)) / 2) * scale;
  const paint = context.createLinearGradient(
    cx - dx * half,
    cy - dy * half,
    cx + dx * half,
    cy + dy * half,
  );
  if (gradient.style === 'reflected') {
    paint.addColorStop(0, last);
    paint.addColorStop(0.5, first);
    paint.addColorStop(1, last);
  } else {
    paint.addColorStop(0, first);
    paint.addColorStop(1, last);
  }
  return paint;
}

/** The content with the color overlay on it, its own alpha kept. */
function overlaid(
  content: OffscreenCanvas,
  {
    color,
    opacity,
    blend,
  }: {
    color: string | CanvasGradient | CanvasPattern;
    opacity: number;
    blend: string;
  },
): OffscreenCanvas {
  const context = content.getContext('2d');
  if (!context) return content;
  if (blend === 'source-over') {
    // Painted on, never past what is there.
    context.globalAlpha = opacity / 100;
    context.globalCompositeOperation = 'source-atop';
    context.fillStyle = color;
    context.fillRect(0, 0, content.width, content.height);
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
    return content;
  }
  // Blended with the content, then cut back to it.
  const [mixed, mixedContext] = createCanvas(content.width, content.height);
  mixedContext.drawImage(content, 0, 0);
  mixedContext.globalAlpha = opacity / 100;
  mixedContext.globalCompositeOperation = blend as GlobalCompositeOperation;
  mixedContext.fillStyle = color;
  mixedContext.fillRect(0, 0, content.width, content.height);
  mixedContext.globalAlpha = 1;
  mixedContext.globalCompositeOperation = 'destination-in';
  mixedContext.drawImage(content, 0, 0);
  return mixed;
}

/**
 * `buffer` (a layer's content on a clear picture) with `style` drawn from
 * it: new pixels, the buffer closed. As it is when nothing is drawn.
 */
export function styled(buffer: ImageBitmap, style: LayerStyle): ImageBitmap {
  const { width, height } = buffer;
  const [, wholeContext] = createCanvas(width, height);
  wholeContext.drawImage(buffer, 0, 0);
  const { data } = wholeContext.getImageData(0, 0, width, height);
  const box = drawnBox(data, width, height);
  if (!box) return buffer;
  const unit = Math.min(width, height) / 100;
  const reach = styleReach(style, unit);
  const x = Math.max(0, box.x - reach);
  const y = Math.max(0, box.y - reach);
  const area: Window = {
    x,
    y,
    width: Math.min(width, box.x + box.width + reach) - x,
    height: Math.min(height, box.y + box.height + reach) - y,
  };

  const [content, contentContext] = createCanvas(area.width, area.height);
  contentContext.drawImage(buffer, -area.x, -area.y);
  const alpha: Alpha = {
    data: new Uint8ClampedArray(area.width * area.height),
    width: area.width,
    height: area.height,
  };
  for (let row = 0; row < area.height; row++) {
    for (let column = 0; column < area.width; column++) {
      alpha.data[row * area.width + column] =
        data[((area.y + row) * width + area.x + column) * 4 + 3];
    }
  }

  const [out, outContext] = createCanvas(area.width, area.height);
  const { dropShadow, outerGlow, innerShadow, innerGlow, stroke } = style;
  const strokes = stroke
    ? strokeMasks(alpha, stroke.width, stroke.position, unit)
    : null;
  // Under the content. As in Photoshop, an outside stroke is part of the
  // shape that casts the shadow and the glow (a sticker's border does).
  const caster = strokes?.outside ?? alpha;
  if (dropShadow) {
    const mask = dropShadowMask(caster, dropShadow, unit);
    draw(
      outContext,
      colored(mask, dropShadow.color),
      dropShadow.opacity,
      'source-over',
    );
  }
  if (outerGlow) {
    const mask = outerGlowMask(caster, outerGlow, unit);
    draw(
      outContext,
      colored(mask, outerGlow.color),
      outerGlow.opacity,
      'source-over',
    );
  }
  if (stroke && strokes?.outside) {
    draw(
      outContext,
      colored(strokes.outside, stroke.color),
      stroke.opacity,
      'source-over',
    );
  }
  // On the content, inside its edges.
  let face = content;
  if (style.patternOverlay) {
    const { patternOverlay: overlay } = style;
    const side = Math.max(0.5, overlay.size * unit);
    const paint = patternPaint(
      contentContext,
      builtInTile(overlay.pattern, side, overlay.color, overlay.background),
      // From the picture's corner, so it stays put as the layer moves.
      { side, angle: overlay.angle, origin: { x: -area.x, y: -area.y } },
    );
    if (paint) face = overlaid(face, { ...overlay, color: paint });
  }
  if (style.gradientOverlay) {
    const paint = gradientPaint(
      contentContext,
      { ...box, x: box.x - area.x, y: box.y - area.y },
      style.gradientOverlay,
    );
    face = overlaid(face, { ...style.gradientOverlay, color: paint });
  }
  if (style.colorOverlay) face = overlaid(face, style.colorOverlay);
  const faceContext = face.getContext('2d');
  if (faceContext) {
    if (style.satin) {
      const { satin } = style;
      draw(
        faceContext,
        colored(satinMask(alpha, satin, unit), satin.color),
        satin.opacity,
        satin.blend === 'source-over'
          ? 'source-atop'
          : (satin.blend as GlobalCompositeOperation),
      );
    }
    if (innerGlow) {
      const mask = innerGlowMask(alpha, innerGlow, unit);
      draw(
        faceContext,
        colored(mask, innerGlow.color),
        innerGlow.opacity,
        'source-atop',
      );
    }
    if (innerShadow) {
      const mask = innerShadowMask(alpha, innerShadow, unit);
      draw(
        faceContext,
        colored(mask, innerShadow.color),
        innerShadow.opacity,
        'source-atop',
      );
    }
    if (stroke && strokes?.inside) {
      draw(
        faceContext,
        colored(strokes.inside, stroke.color),
        stroke.opacity,
        'source-atop',
      );
    }
  }
  draw(outContext, face, 100, 'source-over');
  // The bevel's light and shade over everything, inside or out as its kind says.
  if (style.bevel) {
    const { bevel } = style;
    const { highlight, shadow } = bevelMasks(alpha, bevel, unit);
    draw(
      outContext,
      colored(highlight, bevel.highlightColor),
      bevel.highlightOpacity,
      'screen',
    );
    draw(
      outContext,
      colored(shadow, bevel.shadowColor),
      bevel.shadowOpacity,
      'multiply',
    );
  }

  const [result, resultContext] = createCanvas(width, height);
  resultContext.drawImage(out, area.x, area.y);
  buffer.close();
  return result.transferToImageBitmap();
}
