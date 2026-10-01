import { plainJsonSchema, undescribedFields } from '@photo/director';
import { prop } from '@photo/engine';
import { labTools, tools } from '@photo/engine-tools';
import { describe, expect, test } from 'vitest';

import { propInput, toolFields, toolInput } from '../src';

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

  test('brush strokes and LUT files are not an agent’s to set', () => {
    expect(propInput(prop.strokes({ label: 'Mask', default: [] }))).toBeNull();
    expect(
      propInput(prop.lut({ label: 'LUT', default: { name: '', data: '' } })),
    ).toBeNull();
  });
});

describe('every tool of the catalogue', () => {
  const all = [...tools, ...labTools];

  test.each(all.map((tool) => [tool.id, tool] as const))(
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
