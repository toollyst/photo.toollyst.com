/*
 * How text is set, for both threads: the worker draws with it and the main
 * thread measures with it, so the box on the canvas hugs the drawn text.
 */

/** System font stacks: workers can't load web fonts reliably, so text uses what the device has. */
const FONT_STACKS: Record<string, string> = {
  sans: 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", Times, serif',
  mono: 'ui-monospace, Menlo, Consolas, "Courier New", monospace',
  impact:
    'Impact, Haettenschweiler, "Arial Narrow Bold", "Arial Black", sans-serif',
  hand: '"Bradley Hand", "Segoe Print", "Comic Sans MS", cursive',
  rounded:
    'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif',
};

type TextStyle = {
  text: unknown;
  uppercase: unknown;
  font: unknown;
  weight: unknown;
  background: unknown;
};

export const fontOf = (props: TextStyle, px: number) =>
  `${props.weight} ${px}px ${FONT_STACKS[String(props.font)] ?? FONT_STACKS.sans}`;

/** The lines to draw; none when there is nothing but whitespace. */
export function textLines(props: TextStyle): string[] {
  const content = props.uppercase
    ? String(props.text).toUpperCase()
    : String(props.text);
  return content.trim() ? content.split('\n') : [];
}

export const LINE_HEIGHT = 1.2;
/** Room around the text inside its background box, per pixel of font size. */
export const BOX_PAD = 0.35;

/** The text block at font size `px`: its widest line and its height. */
export function blockSize(
  context: OffscreenCanvasRenderingContext2D,
  lines: string[],
  px: number,
) {
  return {
    width: Math.max(...lines.map((line) => context.measureText(line).width)),
    height: px * LINE_HEIGHT * lines.length - px * (LINE_HEIGHT - 1),
  };
}

/** The block with its background box, if any, at font size `px`. */
export function framedSize(
  context: OffscreenCanvasRenderingContext2D,
  props: TextStyle,
  lines: string[],
  px: number,
) {
  const block = blockSize(context, lines, px);
  const pad = props.background === 'transparent' ? 0 : px * BOX_PAD * 2;
  return { width: block.width + pad, height: block.height + pad };
}

const REFERENCE_PX = 100;
let measurer: OffscreenCanvasRenderingContext2D | null | undefined;

/**
 * Width / height of the text as drawn in its box, or 0 when there is nothing
 * to measure. The canvas handles keep the box this shape.
 */
export function textAspect(props: Record<string, unknown>): number {
  const style = props as TextStyle;
  const lines = textLines(style);
  if (!lines.length || typeof OffscreenCanvas === 'undefined') return 0;
  measurer ??= new OffscreenCanvas(1, 1).getContext('2d');
  if (!measurer) return 0;
  measurer.font = fontOf(style, REFERENCE_PX);
  const size = framedSize(measurer, style, lines, REFERENCE_PX);
  return size.height > 0 ? size.width / size.height : 0;
}
