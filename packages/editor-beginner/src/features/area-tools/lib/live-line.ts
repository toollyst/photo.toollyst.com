import type { Rect } from '@photo/engine';

import { LINE_OVER, LINE_UNDER } from '../../../shared/ui/stage/drawn-line';
import type { XY } from './box';

const point = ({ x, y }: XY) => `${x} ${y}`;

/** A line through points, in the picture's pixels; `closed`: back to the first. */
export const linePath = (points: readonly XY[], closed = false) =>
  points.length ? `M${points.map(point).join('L')}${closed ? 'Z' : ''}` : '';

/** The outline of a box, or of the ellipse in it. */
export function boxPath(
  kind: 'rect' | 'ellipse',
  { x, y, width, height }: Rect,
) {
  if (kind === 'rect') return `M${x} ${y}h${width}v${height}h${-width}Z`;
  const [rx, ry] = [width / 2, height / 2];
  const arc = (by: number) => `a${rx} ${ry} 0 1 0 ${by} 0`;
  return `M${x} ${y + ry}${arc(width)}${arc(-width)}Z`;
}

/** Points to a stretch: what a move of the hand has the browser draw again. */
const STRETCH = 200;

const SVG = 'http://www.w3.org/2000/svg';

/**
 * A line that follows the hand, put in the page as it goes rather than by
 * React, and a long one in stretches: a move costs the same however long
 * the line is by then.
 */
export class LiveLine {
  private stretches: { paths: SVGPathElement[]; points: XY[] }[] = [];

  constructor(private readonly within: SVGElement) {}

  /** Its end, what a finger draws right now. */
  get end(): string {
    return this.stretches.at(-1)?.paths[0].getAttribute('d') ?? '';
  }

  private put(index: number, d: string) {
    let stretch = this.stretches[index];
    if (!stretch) {
      const paths = [LINE_UNDER, LINE_OVER].map((look) => {
        const path = document.createElementNS(SVG, 'path');
        path.setAttribute('class', look);
        this.within.append(path);
        return path;
      });
      stretch = { paths, points: [] };
      this.stretches[index] = stretch;
    }
    for (const path of stretch.paths) path.setAttribute('d', d);
    return stretch;
  }

  /** This line alone. */
  set(d: string) {
    for (const { paths } of this.stretches.splice(1)) {
      for (const path of paths) path.remove();
    }
    this.put(0, d).points = [];
  }

  /** On from where it ends, through these. */
  add(points: readonly XY[]) {
    if (!points.length) return;
    const last = Math.max(0, this.stretches.length - 1);
    const now = this.stretches[last]?.points ?? [];
    const all = [...now, ...points];
    this.put(last, linePath(all)).points = all;
    // The next one starts where this ends.
    if (all.length >= STRETCH) {
      this.put(last + 1, '').points = [all[all.length - 1]];
    }
  }

  clear() {
    for (const { paths } of this.stretches) {
      for (const path of paths) path.remove();
    }
    this.stretches = [];
  }
}
