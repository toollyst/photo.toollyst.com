import type { PropsOf } from '../../schema';
import { setFont } from './layout';
import type { TextPlan } from './plan';
import type { text } from './spec';

/*
 * Worker only. Drawing a text plan, the same in both engines (`render.ts`
 * on a canvas, `gpu.ts` as coverage): each line or piece from its place.
 */

export type Props = PropsOf<typeof text.props>;

export type Drawn = Pick<TextPlan, 'lines' | 'pieces' | 'styles' | 'rules'>;

/**
 * Draws every line or piece of text with `paint`, each from its own place,
 * then its underlines and strikethroughs with `bar`. Styled pieces set
 * their own font first, and their own color when `own`. With `only`, just
 * the lines, pieces and bars of the styles it keeps (plain lines have
 * none: `undefined`).
 */
export function eachText(
  context: OffscreenCanvasRenderingContext2D,
  plan: Drawn,
  paint: (text: string, x: number, y: number) => void,
  bar: (x: number, y: number, width: number, height: number) => void,
  own: boolean,
  only?: (style: number | undefined) => boolean,
) {
  if (!plan.pieces) {
    if (only && !only(undefined)) return;
    for (const line of plan.lines) paint(line.text, line.x, line.y);
    return;
  }
  const { styles } = plan;
  let set = -1;
  const style = (index: number | undefined) => {
    if (!styles || index === undefined) return;
    const found = styles[index];
    if (index !== set) {
      setFont(context, found.props as Props, found.px);
      set = index;
    }
    if (own) {
      context.fillStyle = found.color;
      context.strokeStyle = found.color;
    }
  };
  for (const piece of plan.pieces) {
    if (only && !only(piece.s)) continue;
    style(piece.s);
    context.save();
    const [a, b, c, d] = piece.m;
    context.transform(a, b, c, d, piece.x, piece.y);
    if (piece.rtl) context.direction = 'rtl';
    paint(piece.text, 0, 0);
    context.restore();
  }
  for (const rule of plan.rules ?? []) {
    if (only && !only(rule.s)) continue;
    style(rule.s);
    bar(rule.x, rule.y, rule.width, rule.height);
  }
}
