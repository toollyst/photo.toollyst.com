import { type PathData, segmentCount, segmentOf } from '@photo/engine';

import type { StageRoom } from '../lib/use-stage-room';
import { LightLine } from './light-line';
import { headAt } from './way-handles';

/** The lines of a path over the whole photo, with `heads` where each goes to. */
export function PathLine({
  path,
  at,
  heads,
}: {
  path: PathData;
  at: StageRoom;
  heads: boolean;
}) {
  const place = ({ x, y }: { x: number; y: number }) => ({
    x: x * at.width,
    y: y * at.height,
  });
  const lines = path.map((subpath) => {
    const curves = Array.from({ length: segmentCount(subpath) }, (_, i) =>
      segmentOf(subpath, i),
    ).flatMap((curve) => (curve ? [curve.map(place)] : []));
    const [first] = curves;
    const last = curves.at(-1);
    if (!first || !last) return '';
    const drawn = curves.map(
      ([, b, c, d]) => `C ${b.x} ${b.y} ${c.x} ${c.y} ${d.x} ${d.y}`,
    );
    const [a, b, c, end] = last;
    // The way it comes in: from its handle, or from what is before that.
    const from = [c, b, a].find(
      ({ x, y }) => Math.hypot(end.x - x, end.y - y) > 0.5,
    );
    const angle = from ? Math.atan2(end.y - from.y, end.x - from.x) : null;
    return [
      `M ${first[0].x} ${first[0].y}`,
      ...drawn,
      heads && angle !== null ? headAt(end, angle, 13) : '',
    ].join(' ');
  });
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 size-full overflow-visible"
    >
      <LightLine d={lines.join(' ')} />
    </svg>
  );
}
