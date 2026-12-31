import {
  arcCubics,
  type Cubic,
  cornerArc,
  traceRoundRect,
} from '../core/path/arcs';
import type { VectorTracer } from '../layers/vector';
import { pdfNumber } from '../render/export/pdf-file';

const n = (value: number) => pdfNumber(value);

/**
 * Writes PDF path operators (`m`, `l`, `c`, `h`) from the calls a canvas
 * path takes, so a layer's outline is traced once for drawing, once for
 * SVG and once for PDF. PDF has no arcs: round corners and ellipses become
 * cubic curves (`core/path/arcs.ts`). Keeps the box around every point and
 * handle, for what is painted inside the path only (a gradient's mask).
 */
export class PdfPathWriter implements VectorTracer {
  private parts: string[] = [];
  private at = { x: 0, y: 0 };
  /** Where the subpath began: closing it goes back there. */
  private start = { x: 0, y: 0 };
  private open = false;
  private extent = {
    left: Number.POSITIVE_INFINITY,
    top: Number.POSITIVE_INFINITY,
    right: Number.NEGATIVE_INFINITY,
    bottom: Number.NEGATIVE_INFINITY,
  };

  /** The operators, one per line. */
  get ops() {
    return this.parts.join('\n');
  }

  /** The box around every point and handle; null before any. */
  get bounds() {
    const { left, top, right, bottom } = this.extent;
    return right < left ? null : { left, top, right, bottom };
  }

  private reach(x: number, y: number) {
    const box = this.extent;
    box.left = Math.min(box.left, x);
    box.right = Math.max(box.right, x);
    box.top = Math.min(box.top, y);
    box.bottom = Math.max(box.bottom, y);
  }

  moveTo(x: number, y: number) {
    this.parts.push(`${n(x)} ${n(y)} m`);
    this.reach(x, y);
    this.at = { x, y };
    this.start = { x, y };
    this.open = true;
  }

  lineTo(x: number, y: number) {
    // With no path yet, a line starts one; after a close, it starts again
    // where the closed one began (as canvas does).
    if (!this.open) {
      if (!this.parts.length) {
        this.moveTo(x, y);
        return;
      }
      this.moveTo(this.at.x, this.at.y);
    }
    this.parts.push(`${n(x)} ${n(y)} l`);
    this.reach(x, y);
    this.at = { x, y };
  }

  bezierCurveTo(
    cx1: number,
    cy1: number,
    cx2: number,
    cy2: number,
    x: number,
    y: number,
  ) {
    if (!this.open) this.moveTo(this.at.x, this.at.y);
    this.parts.push(
      `${n(cx1)} ${n(cy1)} ${n(cx2)} ${n(cy2)} ${n(x)} ${n(y)} c`,
    );
    this.reach(cx1, cy1);
    this.reach(cx2, cy2);
    this.reach(x, y);
    this.at = { x, y };
  }

  private curves(curves: readonly Cubic[]) {
    for (const curve of curves) this.bezierCurveTo(...curve);
  }

  /** A corner rounded with radius r, as canvas arcTo draws it. */
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number) {
    const corner = cornerArc(this.at, x1, y1, x2, y2, r);
    if (!corner) {
      this.lineTo(x1, y1);
      return;
    }
    this.lineTo(corner.start.x, corner.start.y);
    this.curves(corner.curves);
  }

  /** Part of an ellipse; a whole one is a closed shape of its own. */
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    _rotation: number,
    start: number,
    end: number,
  ) {
    const first = { x: x + rx * Math.cos(start), y: y + ry * Math.sin(start) };
    if (this.open) this.lineTo(first.x, first.y);
    else this.moveTo(first.x, first.y);
    const whole = end - start >= Math.PI * 2 - 1e-9;
    this.curves(
      arcCubics(x, y, rx, ry, start, whole ? Math.PI * 2 : end - start),
    );
    if (whole) this.closePath();
  }

  roundRect(x: number, y: number, w: number, h: number, radius: number) {
    traceRoundRect(this, x, y, w, h, radius);
  }

  closePath() {
    if (!this.open) return;
    this.parts.push('h');
    this.open = false;
    this.at = this.start;
  }
}
