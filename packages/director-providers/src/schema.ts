// A tool's form as an agent fills it in (docs/ai-and-platform.md §5). The
// engine's prop specs stay the one source: each becomes a Zod type here, so
// the director lists it as JSON Schema and checks every call against it, and
// the engine's own value check still settles what is stored.
//
// The shapes can be held to strictly by a model provider: nothing optional
// (null instead: "leave it as it is"), no maps, nothing recursive. Every
// field says what it is.

import {
  type AnyTool,
  CURVE_CHANNELS,
  fieldSpec,
  MAX_CURVE_POINTS,
  type PropSpec,
} from '@photo/engine';
import { z } from 'zod';

const unit = (n: number, what: string) =>
  z.number().describe(`${what}, in parts of the image: 0 to 1.`).min(n);

const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** What a prop is, for the model: its label, its hint, and what the type cannot say. */
function describe(spec: PropSpec, extra = ''): string {
  return [sentence(spec.label), spec.hint ? sentence(spec.hint) : '', extra]
    .filter(Boolean)
    .join(' ');
}

/**
 * The Zod type of a prop's value, described, or null for the props an agent
 * does not set: brush strokes are painted by hand, and a LUT comes from a
 * `.cube` file.
 */
export function propInput(spec: PropSpec): z.ZodType | null {
  switch (spec.type) {
    case 'number':
      return z
        .number()
        .min(spec.min)
        .max(spec.max)
        .describe(
          describe(
            spec,
            `${spec.min} to ${spec.max}${spec.unit ? ` ${spec.unit}` : ''}.`,
          ),
        );
    case 'boolean':
      return z.boolean().describe(describe(spec));
    case 'select': {
      const labels = spec.options
        .map((option) => `${JSON.stringify(option.value)} (${option.label})`)
        .join(', ');
      const values = spec.options.map((option) => option.value);
      const own = typeof spec.default === 'number' ? z.number() : z.string();
      const choice: z.ZodType = values.every((v) => typeof v === 'string')
        ? z.enum(values as [string, ...string[]])
        : values.length === 1
          ? z.literal(values[0])
          : z.union(
              values.map((v) => z.literal(v)) as unknown as [
                z.ZodType,
                z.ZodType,
              ],
            );
      return (spec.custom ? z.union([choice, own]) : choice).describe(
        describe(
          spec,
          `One of: ${labels}.${spec.custom ? ` Another ${typeof spec.default} is taken too.` : ''}`,
        ),
      );
    }
    case 'color':
      return z
        .string()
        .regex(
          spec.alpha ? /^(#[0-9a-fA-F]{6}|transparent)$/ : /^#[0-9a-fA-F]{6}$/,
        )
        .describe(
          describe(
            spec,
            spec.alpha
              ? 'A color as #rrggbb, or "transparent".'
              : 'A color as #rrggbb.',
          ),
        );
    case 'text':
      return z
        .string()
        .max(spec.maxLength ?? 500)
        .describe(describe(spec));
    case 'rect':
      return z
        .object({
          x: unit(0, 'Left edge').max(1),
          y: unit(0, 'Top edge').max(1),
          width: unit(0.01, 'Width').max(1),
          height: unit(0.01, 'Height').max(1),
        })
        .describe(describe(spec, 'An area of the image, kept inside it.'));
    case 'transform':
      return z
        .object({
          x: z
            .number()
            .describe('Left edge of the box, in parts of the image width.'),
          y: z
            .number()
            .describe('Top edge of the box, in parts of the image height.'),
          width: unit(0.01, 'Width of the box').max(4),
          height: unit(0.01, 'Height of the box').max(4),
          rotation: z
            .number()
            .min(-180)
            .max(180)
            .describe('Degrees clockwise about the center of the box.'),
        })
        .describe(
          describe(
            spec,
            'A box on the image: 0,0 is the top left and 1,1 the bottom right. It may reach past the edges. Its flip, skew and bend stay (reshape sets them).',
          ),
        );
    case 'line':
      return z
        .object({
          x1: z.number().min(-1).max(2).describe('Start, across: 0 to 1.'),
          y1: z.number().min(-1).max(2).describe('Start, down: 0 to 1.'),
          x2: z.number().min(-1).max(2).describe('End, across: 0 to 1.'),
          y2: z.number().min(-1).max(2).describe('End, down: 0 to 1.'),
        })
        .describe(describe(spec, 'Two points on the image.'));
    case 'curve': {
      const points = (what: string) =>
        z
          .array(z.number().min(0).max(1))
          .min(4)
          .max(MAX_CURVE_POINTS * 2)
          .describe(
            `${what}: points as flat input, output pairs in 0 to 1, from dark to bright. [0, 0, 1, 1] changes nothing.`,
          );
      return z
        .object(
          Object.fromEntries(
            CURVE_CHANNELS.map((channel) => [
              channel,
              points(
                channel === 'rgb'
                  ? 'All channels together, applied last'
                  : `The ${channel} channel`,
              ),
            ]),
          ),
        )
        .describe(describe(spec, 'A tone curve for each channel.'));
    }
    case 'photos':
      return z
        .array(z.string().min(1).describe('Id of an open photo.'))
        .max(spec.max)
        .describe(
          describe(
            spec,
            `Ids of other open photos, in order, up to ${spec.max}.${spec.selfFirst === false ? '' : ' The photo being edited comes first by itself.'}`,
          ),
        );
    case 'path': {
      const point = z
        .object({
          x: z.number().min(-3).max(4).describe('Across: 0 left, 1 right.'),
          y: z.number().min(-3).max(4).describe('Down: 0 top, 1 bottom.'),
        })
        .describe('A position in the layer’s box.');
      return z
        .array(
          z
            .object({
              closed: z
                .boolean()
                .describe('True to join the last point back to the first.'),
              points: z
                .array(
                  z
                    .object({
                      x: z
                        .number()
                        .min(-3)
                        .max(4)
                        .describe('Across: 0 left, 1 right.'),
                      y: z
                        .number()
                        .min(-3)
                        .max(4)
                        .describe('Down: 0 top, 1 bottom.'),
                      in: point
                        .nullable()
                        .describe(
                          'Curve handle toward the previous point; null for a corner.',
                        ),
                      out: point
                        .nullable()
                        .describe(
                          'Curve handle toward the next point; null for a corner.',
                        ),
                    })
                    .describe(
                      'An anchor point, with its curve handles as positions (not offsets).',
                    ),
                )
                .min(1)
                .describe('The points, in drawing order.'),
            })
            .describe('One continuous line or shape.'),
        )
        .min(1)
        .describe(
          describe(
            spec,
            'A vector path in 0–1 units of the layer’s box (placement): 0,0 its top left, 1,1 its bottom right. Curves are cubic Béziers through the handles.',
          ),
        );
    }
    case 'strokes':
    case 'lut':
    // Pixels come from merging or rasterizing (the layer tool), not typed.
    case 'asset':
      return null;
  }
}

/** The fields of a tool an agent can set, by key, in form order. */
export function toolFields(tool: AnyTool): Record<string, z.ZodType> {
  const fields: Record<string, z.ZodType> = {};
  for (const key of Object.keys(tool.fields)) {
    const input = propInput(fieldSpec(tool, key));
    if (input) fields[key] = input;
  }
  return fields;
}

/**
 * A tool's whole form as one object: every field, each also taking null for
 * "leave it at its default" (or as it is, when changing a step).
 */
export function toolInput(tool: AnyTool): z.ZodType {
  return z
    .object(
      Object.fromEntries(
        Object.entries(toolFields(tool)).map(([key, input]) => [
          key,
          input.nullable(),
        ]),
      ),
    )
    .describe(`${tool.name}: ${tool.description}`);
}
