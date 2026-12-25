import { plainJsonSchema, undescribedFields } from '@photo/director-mcp';
import { MASK_PROPS, PARAGRAPH_RANGES, prop, readLutFile } from '@photo/engine';
import { layerTools } from '@photo/engine-tools';
import { describe, expect, test } from 'vitest';

import { propInput, toolFields, toolInput } from '../src';
import { heldAsset } from '../src/assets';
import { ParagraphStyleInput } from '../src/schema';

const schemaOf = (spec: Parameters<typeof propInput>[0]) => {
  const input = propInput(spec);
  if (!input) throw new Error('not settable');
  return plainJsonSchema(input);
};

describe('a prop as an agent sets it', () => {
  test('a number keeps its range and says its unit', () => {
    expect(
      schemaOf(
        prop.number({
          label: 'Radius',
          hint: 'How far the blur reaches',
          default: 8,
          min: 0,
          max: 100,
          unit: 'px',
        }),
      ),
    ).toEqual({
      type: 'number',
      minimum: 0,
      maximum: 100,
      description: 'Radius. How far the blur reaches. 0 to 100 px.',
    });
  });

  test('a layer’s vector mask and live mask take what a selection far past the picture, or cropped, leaves', () => {
    const corner = (x: number, y: number) => ({ x, y, in: null, out: null });
    const path = [
      {
        closed: true,
        points: [corner(0.5, -4.76), corner(5.8, 1), corner(0.2, 1)],
      },
    ];
    const { maskPath, maskSelection } = MASK_PROPS;
    expect(propInput(maskPath)?.safeParse(path).success).toBe(true);
    const inBox = prop.path({ label: 'Path', default: [] });
    expect(propInput(inBox)?.safeParse(path).success).toBe(false);
    const parts = [{ op: 'add', shape: { kind: 'lasso', path } }];
    const soft = { parts, feather: 67.8 };
    expect(propInput(maskSelection)?.safeParse(soft).success).toBe(true);
  });

  test('a select lists its values, and what each is called', () => {
    const schema = schemaOf(
      prop.select({
        label: 'Fit',
        default: 'cover',
        options: [
          { value: 'cover', label: 'Fill the frame' },
          { value: 'contain', label: 'Show it all' },
        ],
      }),
    );
    expect(schema.enum).toEqual(['cover', 'contain']);
    expect(schema.description).toBe(
      'Fit. One of: "cover" (Fill the frame), "contain" (Show it all).',
    );
  });

  test('a color is #rrggbb, or transparent when the prop allows', () => {
    const solid = propInput(prop.color({ label: 'Color', default: '#000000' }));
    const clear = propInput(
      prop.color({ label: 'Fill', default: 'transparent', alpha: true }),
    );
    expect(solid?.safeParse('#12abEF').success).toBe(true);
    expect(solid?.safeParse('transparent').success).toBe(false);
    expect(solid?.safeParse('red').success).toBe(false);
    expect(clear?.safeParse('transparent').success).toBe(true);
  });

  test('a box, a line and a curve are plain objects of numbers', () => {
    const box = schemaOf(
      prop.transform({
        label: 'Placement',
        default: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
      }),
    );
    expect(Object.keys(box.properties as object)).toEqual([
      'x',
      'y',
      'width',
      'height',
      'rotation',
    ]);
    expect(undescribedFields(box)).toEqual([]);
    const curve = propInput(
      prop.curve({
        label: 'Curve',
        default: {
          rgb: [0, 0, 1, 1],
          red: [0, 0, 1, 1],
          green: [0, 0, 1, 1],
          blue: [0, 0, 1, 1],
        },
      }),
    );
    expect(
      curve?.safeParse({
        rgb: [0, 0, 0.5, 0.6, 1, 1],
        red: [0, 0, 1, 1],
        green: [0, 0, 1, 1],
        blue: [0, 0, 1, 1],
      }).success,
    ).toBe(true);
    expect(curve?.safeParse({ rgb: [0, 0, 1, 1] }).success).toBe(false);
  });

  test('brush strokes are points in 0–1 and a size; a null color or softness is left out', () => {
    const strokes = propInput(prop.strokes({ label: 'Mask', default: [] }));
    expect(
      strokes?.parse([
        {
          points: [0.1, 0.1, 0.5, 0.5],
          size: 4,
          erase: false,
          color: null,
          soft: 20,
        },
      ]),
    ).toEqual([
      { points: [0.1, 0.1, 0.5, 0.5], size: 4, erase: false, soft: 20 },
    ]);
    expect(
      strokes?.safeParse([{ points: [0.1], size: 4, erase: false }]).success,
    ).toBe(false);
  });

  test('a LUT is read from a .cube file’s text into its own table, kept as an asset (RT-97)', async () => {
    const lut = propInput(
      prop.lut({ label: 'LUT', default: { name: '', asset: '' } }),
    );
    const cube = [
      'TITLE "Same"',
      'LUT_3D_SIZE 2',
      ...[
        '0 0 0',
        '1.5 0 0',
        '0 1 0',
        '1.5 1 0',
        '0 0 1',
        '1.5 0 1',
        '0 1 1',
        '1.5 1 1',
      ],
    ].join('\n');
    const read = lut?.parse({ name: '', cube }) as {
      name: string;
      asset: string;
    };
    expect(read.name).toBe('Same');
    expect(Object.keys(read)).toEqual(['name', 'asset']);
    // The table waits for the edit that uses it: the file's own grid, in
    // floats, past 1 too.
    const held = heldAsset(read.asset);
    expect(held).toBeInstanceOf(Blob);
    const table = readLutFile(await (held as Blob).arrayBuffer());
    expect(table?.size).toBe(2);
    expect(table?.data[3]).toBe(1.5);
    const wrong = lut?.safeParse({ name: 'x', cube: 'hello' });
    expect(wrong?.success).toBe(false);
    expect(JSON.stringify(wrong?.error?.issues)).toContain('.cube');
  });

  test('a gradient’s colors between its ends are places in % and colors', () => {
    const stops = propInput(
      prop.stops({ label: 'Gradient colors', default: [] }),
    );
    const sunset = [
      { at: 40, color: '#ff8a00' },
      { at: 70, color: 'transparent' },
    ];
    expect(stops?.parse(sunset)).toEqual(sunset);
    expect(stops?.safeParse([{ at: 120, color: '#ffffff' }]).success).toBe(
      false,
    );
    expect(stops?.safeParse([{ at: 50, color: 'red' }]).success).toBe(false);
    // As many as wanted: Photoshop and Illustrator have no small limit (was 14).
    expect(
      stops?.safeParse(
        Array.from({ length: 300 }, () => ({ at: 50, color: '#ffffff' })),
      ).success,
    ).toBe(true);
  });

  test('pixels kept as an asset are not typed', () => {
    expect(propInput(prop.asset({ label: 'Pixels', default: '' }))).toBeNull();
  });
});

describe('every element (engine layer)', () => {
  test.each(layerTools.map((tool) => [tool.id, tool] as const))(
    '%s has a schema a strict provider can take, every field described',
    (_id, tool) => {
      const json = plainJsonSchema(toolInput(tool));
      const schema = json as unknown as {
        required?: string[];
        description: string;
      };
      const fields = Object.keys(toolFields(tool));
      // Nothing optional: null says "leave it".
      expect([...(schema.required ?? [])].sort()).toEqual([...fields].sort());
      expect(undescribedFields(schema)).toEqual([]);
      expect(schema.description).toContain(tool.name);
      // Its defaults fit its own schema.
      expect(
        toolInput(tool).safeParse(
          Object.fromEntries(fields.map((key) => [key, null])),
        ).success,
      ).toBe(true);
    },
  );
});

describe('a paragraph’s lengths as an agent sets them (RT-187)', () => {
  test('take the engine’s range: Photoshop’s 1296 pt on 6 pt type', () => {
    for (const [key, [min, max]] of Object.entries(PARAGRAPH_RANGES)) {
      const input =
        ParagraphStyleInput[key as keyof typeof ParagraphStyleInput];
      expect(plainJsonSchema(input)).toMatchObject({
        minimum: min,
        maximum: max,
      });
    }
    // 1296 pt on 6 pt type is 21,600% of it, either way.
    expect(ParagraphStyleInput.indentFirst.safeParse(-21_600).success).toBe(
      true,
    );
    expect(ParagraphStyleInput.spaceAfter.safeParse(21_600).success).toBe(true);
  });
});
