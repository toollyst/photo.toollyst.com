// What E-24 asks of a Mac, and the rules its plan fixed before any value was
// seen (docs/build/items/E-24.md, to do 3 and criterion 6).
const P = { width: 2048, height: 1365, scale: 2048 / 6000 };
const F = { width: 6000, height: 4000, scale: 1 };
const HOLE = 'inpaint large hole';
const MOVE = 'move person';
const PREVIEWS = [
  HOLE,
  'transform 45° + fill',
  'transform angle + fill',
  'panorama fill edges',
];
const small = { width: 600, height: 400, scale: 0.1 };

export const jobs = {
  small: [
    ['info'],
    ...[HOLE, MOVE].map((row) => ['same', row, small]),
    ['pairs', HOLE, small, 2],
    ['longest', HOLE, small, 2],
    ['ups', 900, 600, 4],
    ['wholes', 900, 600, 2, 60],
  ],
  first: [
    ['info'],
    ['ups', F.width, F.height, 12],
    ['wholes', F.width, F.height, 12, 600],
    ...[...PREVIEWS, MOVE].map((row) => ['same', row, P]),
    ['same', HOLE, F],
    ...[...PREVIEWS, MOVE].map((row) => ['pairs', row, P, 28]),
    ['pairs', HOLE, F, 40],
    ['longest', HOLE, F, 12],
  ],
  // The rows that fell short of criterion 6, as many pairs again.
  second: [
    ['info'],
    ...PREVIEWS.map((row) => ['pairs', row, P, 28]),
    ['pairs', HOLE, F, 40],
  ],
};

const median = (all) => {
  const each = [...all].sort((a, b) => a - b);
  const half = each.length >> 1;
  return each.length % 2 ? each[half] : (each[half - 1] + each[half]) / 2;
};
const less = (all, than) => all.map((ms, i) => ms - than[i]);
const said = (all) =>
  `${median(all).toFixed(1)} (${Math.min(...all).toFixed(1)}–${Math.max(...all).toFixed(1)})`;

/** The two rules of to do 3: is the long way long again, and is a way long as it is, or short as the short one is. */
function told(short, long) {
  const gap = median(long) - median(short);
  const again = median(long) >= 50 && median(long) >= 2 * median(short);
  const far = (more) =>
    more.filter((ms) => ms > 0).length >= Math.ceil((more.length * 10) / 12) &&
    median(more) >= gap / 2;
  return {
    again,
    long: (way) => far(less(way, short)),
    short: (way) => far(less(long, way)),
  };
}

export const verdicts = {
  pairs: ({ one, apart }) => {
    const change = less(one, apart);
    const faster = change.filter((ms) => ms < 0).length;
    const slower = change.filter((ms) => ms > 0).length;
    return [
      `${one.length} pairs: faster ${faster}, slower ${slower}, change ${said(change)}; one pass ${said(one)}, a pass each ${said(apart)}`,
    ];
  },
  longest: ({ one, apart }) => {
    const change = less(one, apart);
    return [
      `${one.length} pairs: longer ${change.filter((ms) => ms > 0).length}, change ${said(change)}; one pass ${said(one)}, a pass each ${said(apart)}`,
    ];
  },
  ups: ({ U0, U1, U2, U3 }) => {
    const { again, long } = told(U0, U3);
    return [
      `U0 ${said(U0)}, U1 ${said(U1)}, U2 ${said(U2)}, U3 ${said(U3)}`,
      `again ${again}; U1 long ${long(U1)}; U2 long ${long(U2)}`,
    ];
  },
  wholes: ({ P0, P4, P5 }) => {
    const { again, long, short } = told(P0, P4);
    return [
      `P0 ${said(P0)}, P4 ${said(P4)}, P5 ${said(P5)}`,
      `P0 over 50 ${median(P0) >= 50}; again ${again}; P5 short ${short(P5)}; P5 long ${long(P5)}`,
    ];
  },
};
