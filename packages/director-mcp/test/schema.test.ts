import { describe, expect, test } from 'vitest';
import { z } from 'zod';

import type { JsonObject } from '../src/protocol';

import { plainJsonSchema, undescribedFields } from '../src/schema';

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
