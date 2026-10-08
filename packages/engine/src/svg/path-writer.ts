import type { ShapeTracer } from '../layers/shape/geometry';

const n = (value: number) => Number(value.toFixed(2));

/**
 * Writes SVG path data from the calls a canvas path takes, so a layer's
 * outline is traced once for drawing and once for SVG.
 */
export class SvgPathWriter implements ShapeTracer {
  private parts: string[] = [];
  private at = { x: 0, y: 0 };

  get d() {
    return this.parts.join(' ');
  }

  moveTo(x: number, y: number) {
    this.parts.push(`M ${n(x)} ${n(y)}`);
    this.at = { x, y };
  }

  lineTo(x: number, y: number) {
    this.parts.push(`L ${n(x)} ${n(y)}`);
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
    this.parts.push(
      `C ${n(cx1)} ${n(cy1)} ${n(cx2)} ${n(cy2)} ${n(x)} ${n(y)}`,
    );
    this.at = { x, y };
  }

  /** A corner rounded with radius r, as canvas arcTo draws it. */
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number) {
    const ax = this.at.x - x1;
    const ay = this.at.y - y1;
    const bx = x2 - x1;
    const by = y2 - y1;
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    if (!la || !lb || r <= 0) {
      this.lineTo(x1, y1);
      return;
    }
    const ux = ax / la;
    const uy = ay / la;
    const vx = bx / lb;
    const vy = by / lb;
    const cos = ux * vx + uy * vy;
    const angle = Math.acos(Math.max(-1, Math.min(1, cos)));
    if (angle < 1e-6 || Math.PI - angle < 1e-6) {
      this.lineTo(x1, y1);
      return;
    }
    const reach = r / Math.tan(angle / 2);
    const start = { x: x1 + ux * reach, y: y1 + uy * reach };
    const end = { x: x1 + vx * reach, y: y1 + vy * reach };
    const sweep = ux * vy - uy * vx < 0 ? 1 : 0;
    this.lineTo(start.x, start.y);
    this.parts.push(`A ${n(r)} ${n(r)} 0 0 ${sweep} ${n(end.x)} ${n(end.y)}`);
    this.at = end;
  }

  /** A whole ellipse (the only kind the layers draw). */
  ellipse(x: number, y: number, rx: number, ry: number) {
    this.moveTo(x + rx, y);
    this.parts.push(
      `A ${n(rx)} ${n(ry)} 0 1 1 ${n(x - rx)} ${n(y)}`,
      `A ${n(rx)} ${n(ry)} 0 1 1 ${n(x + rx)} ${n(y)}`,
    );
    this.at = { x: x + rx, y };
  }

  roundRect(x: number, y: number, w: number, h: number, radius: number) {
    const r = Math.max(0, Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2));
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
  }

  closePath() {
    this.parts.push('Z');
  }
}
