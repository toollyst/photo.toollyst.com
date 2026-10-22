import { describe, expect, test } from 'vitest';
import { z } from 'zod';

import type { JsonObject } from '../src/protocol';

import { plainJsonSchema, undescribedFields, withNulls } from '../src/schema';

describe('plainJsonSchema', () => {
  const Image = z
    .object({
      assetId: z.string().min(1).describe('The image asset to place here.'),
      scale: z
        .tuple([z.number(), z.number()])
        .describe('How often the image repeats across the surface, [u, v].'),
      filter: z
        .enum(['smooth', 'pixelated'])
        .describe('How the image looks when it is magnified on the surface.'),
    })
    .describe('An image placed on a surface.');
  const schema = plainJsonSchema(
    z
      .object({
        roughness: z.number().min(0).max(1).optional().describe('Roughness.'),
        colorMap: Image.nullable().optional().describe('Color image.'),
        normalMap: Image.nullable().optional().describe('Normal image.'),
        byId: z.record(z.string(), Image).describe('Images by id.'),
      })
      .describe('Values.'),
  ) as JsonObject & {
    properties: Record<string, JsonObject>;
    $defs: JsonObject;
    required: string[];
  };

  test('keeps constraints, optional fields and maps as Zod has them', () => {
    expect(schema.properties.roughness).toEqual({
      type: 'number',
      minimum: 0,
      maximum: 1,
      description: 'Roughness.',
    });
    expect(schema.required).toEqual(['byId']);
    expect(schema).not.toHaveProperty('$schema');
  });

  test('writes what repeats once, under a name that says what it is', () => {
    expect(Object.keys(schema.$defs)).toEqual(['AnImagePlacedOn']);
    expect(schema.properties.colorMap).toEqual({
      anyOf: [{ $ref: '#/$defs/AnImagePlacedOn' }, { type: 'null' }],
      description: 'Color image.',
    });
    expect(schema.properties.byId?.additionalProperties).toEqual({
      $ref: '#/$defs/AnImagePlacedOn',
    });
    expect(schema.$defs.AnImagePlacedOn).toMatchObject({
      type: 'object',
      required: ['assetId', 'scale', 'filter'],
    });
  });

  test('descriptions are found through references', () => {
    expect(undescribedFields(schema)).toEqual([]);
    const bare = plainJsonSchema(
      z.object({
        a: z.object({ x: z.number() }).describe('A.'),
        list: z.array(z.object({ y: z.string() })).describe('A list.'),
      }),
    );
    expect(undescribedFields(bare)).toEqual(['.a.x', '.list.y']);
  });
});

describe('withNulls', () => {
  test('sets a left-out field that takes null to null, at any depth', () => {
    const stroke = z.object({
      points: z.array(z.number()),
      from: z.array(z.number()).nullable(),
      brush: z
        .object({ size: z.number(), soft: z.number().nullable() })
        .nullable(),
    });
    const input = z.object({
      kind: z.string(),
      strokes: z.array(stroke).nullable(),
      box: z.array(z.number()).nullable(),
    });
    const given = {
      kind: 'spot',
      strokes: [{ points: [0.3, 0.3] }, { points: [0], brush: { size: 2 } }],
    };
    expect(withNulls(input, given)).toEqual({
      kind: 'spot',
      strokes: [
        { points: [0.3, 0.3], from: null, brush: null },
        { points: [0], from: null, brush: { size: 2, soft: null } },
      ],
      box: null,
    });
    expect(input.safeParse(withNulls(input, given)).success).toBe(true);
    // What must be given still must: only null is filled in.
    expect(input.safeParse(withNulls(input, {})).success).toBe(false);
    expect(withNulls(input, null)).toBeNull();
  });
});
