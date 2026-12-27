import { msg } from '@photo/editor';
import { type WarpStyle, warpPoint, warpStyle } from '@photo/engine';

/** The ready-made warps, as they are named, in the order Photoshop has them. */
export const STYLES: readonly { style: WarpStyle; name: string }[] = [
  { style: 'arc', name: msg('Arc') },
  { style: 'arc-lower', name: msg('Arc lower') },
  { style: 'arc-upper', name: msg('Arc upper') },
  { style: 'arch', name: msg('Arch') },
  { style: 'bulge', name: msg('Bulge') },
  { style: 'shell-lower', name: msg('Shell lower') },
  { style: 'shell-upper', name: msg('Shell upper') },
  { style: 'flag', name: msg('Flag') },
  { style: 'wave', name: msg('Wave') },
  { style: 'fish', name: msg('Fish') },
  { style: 'rise', name: msg('Rise') },
  { style: 'fisheye', name: msg('Fisheye') },
  { style: 'inflate', name: msg('Inflate') },
  { style: 'squeeze', name: msg('Squeeze') },
  { style: 'twist', name: msg('Twist') },
];

const LINES = 3;
const STEPS = 8;

/** A little grid bent that way, as a path in a box `width` × `height`, whole however far it goes. */
export function stylePath(
  style: WarpStyle,
  width: number,
  height: number,
): string {
  const mesh = warpStyle(style, 50);
  const lines: [number, number][][] = [];
  for (let k = 0; k <= LINES; k++) {
    const at = k / LINES;
    const along = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);
    lines.push(along.map((s) => warpPoint(mesh, s, at)));
    lines.push(along.map((t) => warpPoint(mesh, at, t)));
  }
  const all = lines.flat();
  const xs = all.map(([x]) => x);
  const ys = all.map(([, y]) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const scale = Math.min(
    1 / (Math.max(...xs) - left),
    1 / (Math.max(...ys) - top),
  );
  const round = (n: number) => Math.round(n * 10) / 10;
  const middle = (from: number, to: number) => (1 - (to - from) * scale) / 2;
  const [dx, dy] = [
    middle(left, Math.max(...xs)),
    middle(top, Math.max(...ys)),
  ];
  return lines
    .map(
      (line) =>
        `M${line
          .map(
            ([x, y]) =>
              `${round(((x - left) * scale + dx) * width)} ${round(((y - top) * scale + dy) * height)}`,
          )
          .join('L')}`,
    )
    .join('');
}
