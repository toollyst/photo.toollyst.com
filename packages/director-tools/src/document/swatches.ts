// Swatches and named text styles as a tool: Illustrator's Swatches panel
// (global swatches that what wears them follows) and Photoshop's Character
// and Paragraph Styles, Illustrator's Graphic Styles and pattern swatches
// (a hidden layer of artwork). Kept in the photo's document; get_photo lists them
// under `library`. One undo a call, proposed or applied as every other edit.

import { type JsonObject, type Tool, tool } from '@photo/director-mcp';
import {
  addHarmony,
  addSwatch,
  addSwatches,
  applyGraphicStyle,
  applySwatch,
  applySwatchToText,
  applyTextStyle,
  brushPreset,
  changeGraphicStyle,
  changeSwatch,
  defineBrushFlow,
  defineCustomShape,
  defineGraphicStyle,
  defineTextStyle,
  type Edit,
  fillWithPattern,
  type InkChange,
  makePattern,
  type PhotoDocument,
  placeCustomShape,
  removeBrush,
  removeCustomShape,
  removeSwatch,
  removeTextStyle,
  saveBrush,
  sizesIn,
  unlinkGraphicStyle,
} from '@photo/doc';
import {
  HARMONY_RULES,
  MAX_OUTLINE_WIDTH,
  normalizeBrush,
  readSwatchFile,
} from '@photo/engine';
import { z } from 'zod';

import {
  BrushInput,
  CharacterStyleInput,
  ParagraphStyleInput,
} from '../schema';
import type { Editing, PhotoOpening, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { PhotoId, photoOf } from './target';
import { chosen, fontValue } from './text';

/** An ink as it is asked for. */
const inkChange = ({
  cmyk,
  ...ink
}: {
  name?: string;
  tint?: number;
  cmyk?: number[];
}): InkChange => ({
  ...ink,
  ...(cmyk ? { cmyk: cmyk as [number, number, number, number] } : {}),
});

export function swatchTools(
  deps: Editing & WindowPorts & Pick<PhotoOpening, 'svgAssets'>,
): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'swatches',
      title: 'Swatches, styles',
      description:
        'The photo’s swatches and named text styles (get_photo’s `library`). "set" adds one (`id` null; `swatch.harmony`: a color group of five) or changes it (`name`, `swatch`, `style`): a global swatch’s new color, a style’s new settings, reach what follows it unless set otherwise by hand. "remove" lets what followed keep its look. "apply": a swatch on layers `to.layers` (their fill or color, or `to.key`), or on letters of `to.stepId` chosen as text_style chooses; a style on letters or paragraphs of `to.stepId` (`to.clear` drops settings set by hand). Returns `id` on "set" (`ids` from a file). "graphic" (Illustrator’s graphic styles: fill, stroke, Appearance, effects, opacity, blend, a layer’s style): "set" keeps the look of `to.layers[0]` (with `id`: redefines it from there; only `name`: renames), "apply" puts it on `to.layers`, which follow it, "unlink" stops them following. "pattern" (Object › Pattern › Make): "set" copies `to.layers` onto a hidden layer, the swatch (its id; the artwork stays), "apply" fills the shapes and paths `to.layers` with swatch `id` (or `pattern.picture`), tiled as `pattern` says. "brush" (Photoshop’s brush presets): "set" with `to.layers` (one) or `to.picture` makes a sampled tip of that layer alone or of what shows, in the selection if any (Define Brush Preset), with `brush`’s settings; else keeps `brush` by `name`; with `id` changes its name and settings. Paint with it: paint’s `brush.preset`. "shape" (Photoshop’s custom shapes): "set" keeps the outlines of the filled shapes and paths `to.layers` by `name` (Define Custom Shape; with `id`: redefines it); "apply" draws shape `id` (or `name`) as a new path layer where `shape` says (Custom Shape tool), returning its `stepId`.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          kind: z.enum([
            'swatch',
            'character',
            'paragraph',
            'graphic',
            'pattern',
            'brush',
            'shape',
          ]),
          action: z.enum(['set', 'remove', 'apply', 'unlink']),
          id: z.string().nullable().describe('Which; null to add one.'),
          name: z.string().nullable(),
          swatch: z
            .object({
              color: z.string().optional().describe('#rrggbb.'),
              global: z
                .boolean()
                .optional()
                .describe('Followed where applied.'),
              file: z
                .string()
                .optional()
                .describe(
                  'An .ase, .aco, CSS, HTML or SVG file, base64: adds its colors.',
                ),
              harmony: z
                .enum(HARMONY_RULES)
                .optional()
                .describe(
                  'Adds a color group of five that go with `color` by this rule (Color Guide), named `name` or for them.',
                ),
              ink: z
                .object({
                  name: z.string().optional(),
                  tint: z.number().min(1).max(100).optional(),
                  cmyk: z
                    .array(z.number().min(0).max(100))
                    .length(4)
                    .optional()
                    .describe('What stands for it.'),
                })
                .nullish()
                .describe(
                  'A spot color: on a plate of its own in a PDF. The same `name`, the same ink; null mixes it again.',
                ),
              group: z
                .string()
                .optional()
                .describe('Its color group, by name; "" takes it out.'),
            })
            .nullable()
            .describe('"set" on a swatch.'),
          pattern: z
            .object({
              tile: z
                .enum([
                  'grid',
                  'brick-row',
                  'brick-column',
                  'hex-column',
                  'hex-row',
                ])
                .optional(),
              offset: z
                .enum(['1/2', '1/3', '1/4', '1/5'])
                .optional()
                .describe('Bricks: of a repeat.'),
              gapX: z
                .number()
                .min(-90)
                .max(400)
                .optional()
                .describe('% of the artwork; below 0 overlaps.'),
              gapY: z.number().min(-90).max(400).optional(),
              size: z
                .number()
                .min(0.5)
                .max(100)
                .optional()
                .describe('Artwork width, % of the shorter side.'),
              angle: z.number().min(-180).max(180).optional(),
              x: z
                .number()
                .min(-100)
                .max(100)
                .optional()
                .describe('Moved, % of a repeat.'),
              y: z.number().min(-100).max(100).optional(),
              on: z
                .enum(['fill', 'stroke', 'overlay'])
                .optional()
                .describe('With `picture`: a layer style’s instead of a fill.'),
              background: z
                .string()
                .optional()
                .describe('#rrggbb or transparent.'),
              picture: z
                .string()
                .optional()
                .describe(
                  'Fill with this picture instead of swatch `id`: a data: address (PNG, JPEG, WebP, GIF).',
                ),
            })
            .nullable()
            .optional()
            .describe('"apply" on a pattern: how it tiles.'),
          style: z
            .object({
              ...CharacterStyleInput,
              ...ParagraphStyleInput,
              size: z
                .number()
                .positive()
                .optional()
                .describe('% of the photo’s shorter side, on every text.'),
            })
            .nullable()
            .describe('A style’s settings, of its kind.'),
          brush: BrushInput.nullish().describe('A brush preset’s settings.'),
          shape: z
            .object({
              x: z.number().optional().describe('Its middle, 0–1.'),
              y: z.number().optional(),
              size: z
                .number()
                .min(0.1)
                .max(1000)
                .optional()
                .describe('Width, % of the shorter side (50).'),
              fill: z.string().optional(),
              stroke: z.string().optional(),
              strokeWidth: z.number().min(0).max(MAX_OUTLINE_WIDTH).optional(),
            })
            .nullish()
            .describe('shape "apply": where and how it is drawn.'),
          to: z
            .object({
              layers: z.array(z.string()).optional(),
              key: z.string().optional().describe('A color value’s name.'),
              stepId: z.string().optional().describe('A text step.'),
              find: z.string().min(1).optional(),
              occurrence: z.number().int().min(0).optional(),
              ranges: z
                .array(
                  z.object({
                    start: z.number().int().min(0),
                    end: z.number().int().min(0),
                  }),
                )
                .optional(),
              paragraphs: z.array(z.number().int().min(0)).optional(),
              clear: z.boolean().optional(),
              picture: z
                .boolean()
                .optional()
                .describe('brush: the tip of what shows.'),
              merge: z
                .boolean()
                .optional()
                .describe(
                  'graphic: only what the style says, followed by none.',
                ),
            })
            .nullable()
            .describe('"apply": onto what.'),
        })
        .describe('Which swatch or style, and what to do.'),
      run: async (input, context) => {
        const { kind, action, id } = input;
        const to = input.to ?? {};
        const swatch = input.swatch ?? {};
        const needId = () => {
          if (!id) throw new Error(`${action} takes the \`id\`.`);
          return id;
        };
        if (kind === 'brush' && action === 'set' && !id) {
          const layers = to.layers ?? (to.stepId ? [to.stepId] : []);
          if (layers.length || to.picture) {
            const { photo } = photoOf(deps, context, input.photoId);
            const ready = preparedOr(
              await defineBrushFlow(
                photo.document,
                {
                  from: layers[0],
                  name: input.name ?? undefined,
                  brush: normalizeBrush(input.brush) ?? undefined,
                },
                deps.ports(context, photo.id),
              ),
              ({ problem }) =>
                problem === 'nothing'
                  ? `There is no layer ${layers[0]}.`
                  : 'Nothing is drawn there to make a tip of: it is all white or clear.',
            );
            return edit(context, photo.id, ready.make, (_after, made) => ({
              id: made.result,
            }));
          }
        }
        // A pattern of a picture: kept as an asset first.
        let picture: string | null = null;
        if (
          kind === 'pattern' &&
          action === 'apply' &&
          input.pattern?.picture
        ) {
          const href = input.pattern.picture;
          picture = (await deps.svgAssets(context, [href]))[href] ?? null;
          if (!picture)
            throw new Error(
              'The picture is a data: address of a PNG, JPEG, WebP or GIF.',
            );
        }
        const frame = photoOf(deps, context, input.photoId).photo.frame;
        const measured = { sizes: sizesIn(frame), frame };
        const make = (
          now: PhotoDocument,
          others: string[],
        ): Edit<unknown> | null => {
          if (kind === 'shape') {
            if (action === 'remove') return removeCustomShape(now, needId());
            if (action === 'apply') {
              const shape = id ?? input.name;
              if (!shape) throw new Error('apply takes the `id` or `name`.');
              return placeCustomShape(
                now,
                { ...input.shape, shape },
                frame,
                others,
              );
            }
            if (action !== 'set') {
              throw new Error('A shape is "set" (defined) or "apply"ed.');
            }
            return defineCustomShape(
              now,
              {
                ids: to.layers ?? (to.stepId ? [to.stepId] : []),
                name: input.name ?? undefined,
                id: id ?? undefined,
              },
              frame,
            );
          }
          if (kind === 'brush') {
            if (action === 'remove') return removeBrush(now, needId());
            if (action !== 'set') {
              throw new Error('A brush is painted with: paint’s brush.preset.');
            }
            const was = id ? brushPreset(now, id) : null;
            return saveBrush(now, {
              id: was?.id ?? id ?? undefined,
              name: input.name ?? undefined,
              brush: { ...was?.style, ...normalizeBrush(input.brush) },
            });
          }
          if (kind === 'pattern') {
            const layers = to.layers ?? (to.stepId ? [to.stepId] : []);
            if (action === 'set') {
              return makePattern(now, layers, { name: input.name });
            }
            if (action === 'apply') {
              return fillWithPattern(
                now,
                layers,
                picture ? { picture } : needId(),
                input.pattern ?? {},
              );
            }
            throw new Error('A pattern is "set" (made) or "apply"ed.');
          }
          if (kind === 'graphic') {
            const layers = to.layers ?? (to.stepId ? [to.stepId] : []);
            if (action === 'unlink') return unlinkGraphicStyle(now, layers);
            if (action === 'remove') {
              return changeGraphicStyle(now, needId(), null);
            }
            if (action === 'apply') {
              return applyGraphicStyle(now, layers, needId(), {
                merge: to.merge === true,
              });
            }
            if (!layers.length) {
              if (id && input.name) {
                return changeGraphicStyle(now, id, { name: input.name });
              }
              throw new Error('A graphic style is kept from `to.layers`.');
            }
            return defineGraphicStyle(now, {
              from: layers[0],
              id,
              name: input.name,
            });
          }
          if (action === 'unlink') {
            throw new Error('unlink is for graphic styles.');
          }
          if (kind === 'swatch') {
            if (action === 'set') {
              if (!id && swatch.file) {
                const read = readSwatchFile(
                  Uint8Array.from(atob(swatch.file.replace(/\s+/g, '')), (c) =>
                    c.charCodeAt(0),
                  ),
                );
                if (!read) throw new Error('No colors were found in it.');
                return addSwatches(now, read);
              }
              if (!id && swatch.harmony) {
                if (!swatch.color) throw new Error('A harmony takes a color.');
                return addHarmony(
                  now,
                  swatch.color,
                  swatch.harmony,
                  input.name,
                );
              }
              if (!id) {
                if (!swatch.color && !swatch.ink) {
                  throw new Error('A swatch takes a color.');
                }
                return addSwatch(now, {
                  ...(swatch.ink ? { ink: inkChange(swatch.ink) } : {}),
                  ...(swatch.group ? { group: swatch.group } : {}),
                  name: input.name ?? '',
                  color: swatch.color,
                  global: swatch.global ?? false,
                });
              }
              return changeSwatch(now, id, {
                ...(input.name ? { name: input.name } : {}),
                ...(swatch.color ? { color: swatch.color } : {}),
                ...(swatch.global !== undefined
                  ? { global: swatch.global }
                  : {}),
                ...(swatch.group !== undefined ? { group: swatch.group } : {}),
                ...(swatch.ink !== undefined
                  ? { ink: swatch.ink && inkChange(swatch.ink) }
                  : {}),
              });
            }
            if (action === 'remove') return removeSwatch(now, needId());
            const letters =
              to.stepId && (to.find || to.ranges)
                ? chosen(
                    now,
                    to.stepId,
                    to.find ?? null,
                    to.occurrence ?? null,
                    to.ranges ?? null,
                  )
                : null;
            if (typeof letters === 'string') throw new Error(letters);
            if (letters && to.stepId) {
              return applySwatchToText(now, to.stepId, letters, needId());
            }
            const layers = to.layers ?? (to.stepId ? [to.stepId] : []);
            return applySwatch(now, layers, needId(), to.key ?? null);
          }
          if (action === 'set') {
            const style: Record<string, unknown> = { ...input.style };
            if (typeof style.font === 'string') {
              style.font = fontValue(style.font);
            }
            return defineTextStyle(
              now,
              kind,
              { id, name: input.name, style },
              measured,
            );
          }
          if (action === 'remove') return removeTextStyle(now, kind, needId());
          if (!to.stepId) throw new Error('apply takes `to.stepId`.');
          const letters =
            kind === 'character'
              ? chosen(
                  now,
                  to.stepId,
                  to.find ?? null,
                  to.occurrence ?? null,
                  to.ranges ?? null,
                )
              : [];
          if (typeof letters === 'string') throw new Error(letters);
          return applyTextStyle(
            now,
            to.stepId,
            kind,
            needId(),
            { ranges: letters, paragraphs: to.paragraphs ?? [] },
            to.clear === true,
            measured,
          );
        };
        return edit(
          context,
          input.photoId,
          make,
          (_after, made): JsonObject =>
            kind === 'shape' && action === 'apply'
              ? { stepId: made.result as string }
              : action !== 'set'
                ? {}
                : Array.isArray(made.result)
                  ? { ids: made.result as string[] }
                  : { id: typeof made.result === 'string' ? made.result : id },
          {
            unchanged:
              'Nothing changed: no such one, or set so already (a shape needs filled shapes or paths).',
          },
        );
      },
    }),
  ];
}
