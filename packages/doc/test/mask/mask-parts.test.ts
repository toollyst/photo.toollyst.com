import type { Area, AreaOp, AreaShape, FormValues } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  drawnArea,
  jobsOf,
  type MaskNow,
  maskEdit,
  maskNow,
  maskRows,
  type PhotoDocument,
  type Step,
  withoutRow,
  withPart,
  withRow,
  withStroke,
} from '../../src';
import { after, EMPTY } from '../fixtures';

/*
 * A mask as a list of parts. What the engine makes of an area is folded here
 * over a few points as it folds pixels: added a + b − ab, taken a(1 − b),
 * intersected ab.
 */

const adjust = (values: FormValues): PhotoDocument => ({
  ...EMPTY,
  steps: [
    {
      id: 'adjust',
      toolId: 'layer:adjust',
      enabled: true,
      values: { brightness: 40, ...values },
    },
  ],
});

/** Shapes named by the pixels asset they are, with how much each is in at a few points. */
const AT: Record<string, number[]> = {
  sky: [1, 1, 0.5, 0, 0],
  person: [0, 1, 0.25, 0.5, 0],
  sunset: [0.75, 0.5, 1, 1, 0],
  brush: [0, 0, 1, 0.5, 0],
};
const POINTS = 5;

const pixels = (name: keyof typeof AT): AreaShape => ({
  kind: 'pixels',
  asset: name as string,
});

/** One stroke's reach at the points, by how wide it is written. */
const stroke = (name: string, hide = false, cover?: number) => ({
  hide,
  size: Object.keys(AT).indexOf(name) + 1,
  points: [0.5, 0.5],
  ...(cover === undefined ? {} : { cover }),
});

function folded(area: Area): number[] {
  let made: number[] = Array.from({ length: POINTS }, () => 0);
  for (const { op, shape } of area.parts) {
    if (shape.kind === 'paint' && shape.over) {
      for (const each of shape.strokes) {
        const by = Object.values(AT)[each.size - 1].map(
          (at) => (at * (each.cover ?? 100)) / 100,
        );
        made = made.map((m, i) =>
          each.erase ? m * (1 - by[i]) : m + by[i] - m * by[i],
        );
      }
      continue;
    }
    const by = shaped(shape);
    made = made.map((m, i) =>
      op === 'add'
        ? m + by[i] - m * by[i]
        : op === 'subtract'
          ? m * (1 - by[i])
          : m * by[i],
    );
  }
  return area.invert ? made.map((m) => 1 - m) : made;
}

function shaped(shape: AreaShape): number[] {
  switch (shape.kind) {
    case 'pixels':
      return AT[shape.asset];
    case 'area':
      return folded(shape.area);
    case 'rect':
      return Array.from({ length: POINTS }, () => 1);
    default:
      throw new Error(shape.kind);
  }
}

/** How much of the layer shows at the points, as its job says it. */
function shown(photo: PhotoDocument): number[] {
  const { props } = jobsOf(photo)[0].layers[0];
  if (props.mask === 'none') return Array.from({ length: POINTS }, () => 1);
  const made = folded(props.maskSelection as Area);
  return props.maskInvert ? made.map((m) => 1 - m) : made;
}

const maskOf = (photo: PhotoDocument): MaskNow => {
  const mask = maskNow(photo, 'adjust');
  if (!mask || mask === 'brightness') throw new Error('no mask');
  return mask;
};

const put = (photo: PhotoDocument, mask: MaskNow | null) => {
  if (!mask) throw new Error('no such row');
  return after(photo, maskEdit(photo, mask, 'Change mask'));
};

const add = (photo: PhotoDocument, op: AreaOp, name: string) =>
  put(photo, withPart(maskOf(photo), op, pixels(name)));

const rows = (photo: PhotoDocument) =>
  maskRows(maskOf(photo)).map(
    ({ op, role, shape, off }) =>
      `${role === 'part' ? op : role} ${shape.kind === 'pixels' ? shape.asset : shape.kind}${off ? ' off' : ''}`,
  );

const near = (made: number[], wanted: number[]) =>
  made.forEach((m, i) => {
    expect(m).toBeCloseTo(wanted[i], 10);
  });

const OPS: Record<AreaOp, (m: number, b: number) => number> = {
  add: (m, b) => m + b - m * b,
  subtract: (m, b) => m * (1 - b),
  intersect: (m, b) => m * b,
};

describe('a mask as a list of parts', () => {
  it('draws what its rows say, in order: from nothing, or from all where the first takes away', () => {
    const ops: AreaOp[] = ['add', 'subtract', 'intersect'];
    for (const a of ops)
      for (const b of ops)
        for (const c of ops) {
          const photo = add(
            add(add(adjust({}), a, 'sky'), b, 'person'),
            c,
            'sunset',
          );
          expect(rows(photo)).toEqual([
            `${a} sky`,
            `${b} person`,
            `${c} sunset`,
          ]);
          const wanted = AT.sky.map((_, i) => {
            const start = a === 'add' ? 0 : 1;
            return OPS[c](
              OPS[b](OPS[a](start, AT.sky[i]), AT.person[i]),
              AT.sunset[i],
            );
          });
          near(shown(photo), wanted);
        }
  });

  it('adds what is added to an inverted mask too, no level deeper for it', () => {
    for (const op of ['add', 'subtract', 'intersect'] as const) {
      const start = adjust({
        mask: 'area',
        maskSelection: {
          parts: [
            { op: 'add', shape: pixels('sky') },
            { op: 'subtract', shape: pixels('person') },
          ],
          feather: 0,
          invert: false,
        },
        maskFeather: 0,
        maskInvert: true,
      });
      const was = shown(start);
      // What it says before is what shows: all, less the sky, and the person.
      expect(rows(start)).toEqual(['subtract sky', 'add person']);
      let photo = start;
      let wanted = was;
      for (let i = 0; i < 10; i++) {
        photo = add(photo, op, 'sunset');
        wanted = wanted.map((m, at) => OPS[op](m, AT.sunset[at]));
      }
      near(shown(photo), wanted);
      expect(rows(photo).at(-1)).toBe(`${op} sunset`);
      expect(maskRows(maskOf(photo))).toHaveLength(12);
    }
  });

  it('keeps one brush row however often it turns from showing to hiding, and shows whole what was hidden whole', () => {
    let photo = add(adjust({}), 'add', 'sky');
    for (let i = 0; i < 30; i++) {
      photo = put(
        photo,
        withStroke(maskOf(photo), stroke('brush', i % 2 === 0)),
      );
    }
    expect(rows(photo)).toEqual(['add sky', 'brush paint']);
    // Hidden at 100 % and shown again there: all in, where it was too.
    const last = shown(photo);
    expect(last[2]).toBe(1);
    expect(last[0]).toBe(1);
  });

  it('takes half at 50 %, and half of what is left the next time', () => {
    const once = put(
      add(adjust({}), 'add', 'sky'),
      withStroke(
        maskOf(add(adjust({}), 'add', 'sky')),
        stroke('sky', true, 50),
      ),
    );
    expect(shown(once)[0]).toBeCloseTo(0.5, 10);
    const twice = put(once, withStroke(maskOf(once), stroke('sky', true, 50)));
    expect(shown(twice)[0]).toBeCloseTo(0.25, 10);
    expect(rows(twice)).toEqual(['add sky', 'brush paint']);
  });

  it('starts from all of a layer with no mask when the first stroke hides, from nothing when it shows', () => {
    const hidden = put(
      adjust({}),
      withStroke(maskOf(adjust({})), stroke('brush', true)),
    );
    near(
      shown(hidden),
      AT.brush.map((b) => 1 - b),
    );
    // What comes after is on the same level, and the row is still one.
    near(
      shown(put(hidden, withStroke(maskOf(hidden), stroke('brush')))),
      AT.brush.map((b) => 1 - b + b * b),
    );
    const only = put(
      adjust({}),
      withStroke(maskOf(adjust({})), stroke('brush')),
    );
    near(shown(only), AT.brush);
  });

  it('paints what shows on an inverted mask as well', () => {
    const start = adjust({
      mask: 'pixels',
      maskImage: 'sky',
      maskFeather: 0,
      maskInvert: true,
    });
    const showing = put(start, withStroke(maskOf(start), stroke('brush')));
    near(
      shown(showing),
      AT.sky.map((s, i) => OPS.add(1 - s, AT.brush[i])),
    );
    const hiding = put(
      showing,
      withStroke(maskOf(showing), stroke('brush', true)),
    );
    near(
      shown(hiding),
      AT.sky.map((s, i) =>
        OPS.subtract(OPS.add(1 - s, AT.brush[i]), AT.brush[i]),
      ),
    );
    expect(rows(hiding)).toEqual(['subtract sky', 'brush paint']);
  });
});

describe('parts switched off', () => {
  const all = () =>
    add(
      add(add(adjust({}), 'add', 'sky'), 'subtract', 'person'),
      'intersect',
      'sunset',
    );

  it('draws as if the part were taken out, whichever it is', () => {
    const photo = all();
    maskRows(maskOf(photo)).forEach((row) => {
      const off = put(photo, withRow(maskOf(photo), row, { off: true }));
      const out = put(photo, withoutRow(maskOf(photo), row));
      near(shown(off), shown(out));
      expect(rows(off).filter((each) => each.endsWith(' off'))).toHaveLength(1);
      const again = put(
        off,
        withRow(maskOf(off), maskRows(maskOf(off))[row.path[0]], {
          off: false,
        }),
      );
      expect(again.steps[0].values).toEqual(photo.steps[0].values);
    });
  });

  it('leaves the sky − person mask taking the person from all when the sky goes', () => {
    const photo = add(add(adjust({}), 'add', 'sky'), 'subtract', 'person');
    const [sky] = maskRows(maskOf(photo));
    const off = put(photo, withRow(maskOf(photo), sky, { off: true }));
    near(
      shown(off),
      AT.person.map((p) => 1 - p),
    );
  });

  it('is as switched off as a whole when none is on, and gone with its last part', () => {
    let photo = add(adjust({}), 'add', 'sky');
    const [sky] = maskRows(maskOf(photo));
    const off = put(photo, withRow(maskOf(photo), sky, { off: true }));
    expect(jobsOf(off)[0].layers[0].props.mask).toBe('none');
    photo = put(photo, withoutRow(maskOf(photo), sky));
    expect(photo.steps[0].values.mask).toBe('none');
    expect(maskOf(photo).is).toBe('none');
  });

  it('switches all of it off and on, the mask kept', () => {
    const photo = all();
    const off = put(photo, { ...maskOf(photo), off: true });
    expect(jobsOf(off)[0].layers[0].props.mask).toBe('none');
    near(shown(off), shown(adjust({})));
    const on = put(off, { ...maskOf(off), off: false });
    expect(on.steps[0].values).toEqual(photo.steps[0].values);
  });
});

describe('a mask with its edge refined', () => {
  const refined = (): PhotoDocument =>
    adjust({
      mask: 'area',
      maskSelection: {
        parts: [
          {
            op: 'add',
            shape: {
              kind: 'area',
              area: {
                parts: [
                  { op: 'add', shape: pixels('sky') },
                  { op: 'subtract', shape: pixels('person') },
                ],
                feather: 0,
                invert: false,
                modify: [
                  {
                    kind: 'edge',
                    specks: 0,
                    even: 0,
                    radius: 2,
                    contrast: 0,
                    move: 0,
                  },
                ],
              },
            },
          },
        ],
        feather: 0,
        invert: false,
      },
      maskFeather: 0,
    });

  it('is a row over what it refined, and what comes after is over it', () => {
    const photo = put(
      refined(),
      withStroke(maskOf(refined()), stroke('brush')),
    );
    expect(rows(photo)).toEqual([
      'add sky',
      'subtract person',
      'edge area',
      'brush paint',
    ]);
    // Switched off, it is as it was before; taken out, too.
    const edge = maskRows(maskOf(photo))[2];
    const off = put(photo, withRow(maskOf(photo), edge, { off: true }));
    expect(rows(off)[2]).toBe('edge area off');
    const out = put(photo, withoutRow(maskOf(photo), edge));
    expect(rows(out)).toEqual(['add sky', 'subtract person', 'brush paint']);
    near(shown(off), shown(out));
    // A part inside it is changed where it is.
    const inner = put(
      photo,
      withRow(maskOf(photo), maskRows(maskOf(photo))[1], { op: 'intersect' }),
    );
    expect(rows(inner)).toEqual([
      'add sky',
      'intersect person',
      'edge area',
      'brush paint',
    ]);
    const none = maskRows(maskOf(photo)).slice(0, 2);
    const one = put(photo, withoutRow(maskOf(photo), none[1]));
    expect(rows(put(one, withoutRow(maskOf(one), none[0])))).toEqual([
      'brush paint',
    ]);
  });
});

describe('any mask as a list', () => {
  const step = (values: FormValues): Step => adjust(values).steps[0];

  it('reads without changing, and says of each kind the one part it is', () => {
    const kinds: [FormValues, string[]][] = [
      [{ mask: 'none' }, []],
      [{ mask: 'rect', maskFeather: 5 }, ['add rect']],
      [{ mask: 'ellipse', maskInvert: true }, ['subtract ellipse']],
      [{ mask: 'linear' }, ['add linear']],
      [{ mask: 'subject' }, ['add subject']],
      [{ mask: 'layer', maskLayer: 'x' }, ['add layer']],
      [{ mask: 'path' }, ['add lasso']],
      [{ mask: 'pixels', maskImage: 'sky' }, ['add sky']],
    ];
    for (const [values, wanted] of kinds) {
      expect(rows(adjust(values))).toEqual(wanted);
    }
    const [background] = maskRows(maskOf(adjust({ mask: 'background' })));
    expect(background).toMatchObject({
      shape: { kind: 'subject' },
      outside: true,
    });
    expect(
      maskNow(
        {
          ...EMPTY,
          steps: [step({ mask: 'layer', maskLayer: 'x', maskLuminance: true })],
        },
        'adjust',
      ),
    ).toBe('brightness');
  });

  it('keeps the soft edge a mask had as its part’s own, so what is painted on it is as sharp as it is painted', () => {
    const photo = adjust({ mask: 'rect', maskFeather: 5 });
    const painted = put(photo, withStroke(maskOf(photo), stroke('brush')));
    expect(maskRows(maskOf(painted))[0]).toMatchObject({
      shape: { kind: 'rect' },
      soft: 5,
    });
    expect(painted.steps[0].values.maskFeather).toBe(0);
    const brush = maskRows(maskOf(painted))[1];
    // The brush gone, it is the very mask it was.
    const back = put(painted, withoutRow(maskOf(painted), brush));
    expect(back.steps[0].values).toMatchObject({
      mask: 'rect',
      maskFeather: 5,
      maskInvert: false,
    });
  });

  it('says of an area kept from before the same as it draws', () => {
    const area: Area = {
      parts: [{ op: 'add', shape: pixels('sky') }],
      feather: 0,
      invert: false,
    };
    // Nothing new in it: given as it is.
    expect(drawnArea(area)).toBe(area);
  });
});
