// Adding to a photo: an element (one engine layer) on a layer of its own or
// the one given. It goes on top unless told where, as an agent means it,
// but the photo's own settings, which have an order of their own.

import {
  type JsonObject,
  type Tool,
  type ToolContext,
  type ToolResult,
  tool,
} from '@photo/director-mcp';
import {
  addBoard,
  addLayer,
  addStrokes,
  applySymbolism,
  BOARD_TOOL,
  blobBrushFlow,
  brushOnPhoto,
  brushPreset,
  cameraRawFlow,
  curvatureFlow,
  drawLines,
  type Edit,
  erasePaths,
  eraseShapesFlow,
  insertStep,
  joinAlong,
  type LensBy,
  type LineToolInput,
  liquifyPaths,
  magneticPenFlow,
  nextLayerName,
  ownPlace,
  type PhotoDocument,
  pencilFlow,
  RAW_TOOL,
  type StrokePathInput,
  settle,
  shaperFlow,
  smoothPaths,
  sprayLayerSymbols,
  stoodValues,
  strokePath,
  uprightAsked,
} from '@photo/doc';
import {
  type FormValues,
  MAX_SEGMENTS,
  MIN_SEGMENTS,
  normalizeStroke,
  normalizeSymmetry,
  type Stroke,
  SYMBOLISM_TOOLS,
  SYMMETRY_KINDS,
  type SymbolismTool,
  type SymmetryKind,
  VECTOR_LIQUIFY_TOOLS,
} from '@photo/engine';
import { layerMenu, OUR_BRUSHES, ourBrush } from '@photo/engine-tools';
import { z } from 'zod';
import {
  AUTO_MASK_FIELDS,
  BrushInput,
  PressureInput,
  SAMPLE_ONCE,
  strokeInput,
  TiltInput,
} from '../schema';
import { unfocusedNote } from './blur';
import type { Editing, StraightLines, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { TOLD, whyNot } from './straight';
import { PhotoId, photoOf, unselected } from './target';
import { checked, toolOf, Values } from './values';

const LayerId = z.string().min(1).nullable();

/** The photo with a layer (a board) selected: what is added goes on it. */
function onLayer(photo: PhotoDocument, layerId: string): PhotoDocument {
  if (!photo.groups[layerId]?.board) {
    throw new Error(
      `The photo has no layer ${layerId}. get_photo shows its layers (groups of kind "layer").`,
    );
  }
  return { ...photo, selection: { kind: 'group', groupId: layerId } };
}

/**
 * Where one of the photo's own settings goes (`ownPlace`), so the photo is
 * the same whichever is added first: Black & white under the colors that
 * tint it. Null for anything else, and once there are layers: on top it
 * changes them too.
 */
function placeInPhoto(
  photo: PhotoDocument,
  toolId: string,
  values: FormValues,
): number | null {
  const layered = photo.steps.some(
    ({ groupId }) => groupId && photo.groups[groupId]?.board,
  );
  return layered ? null : ownPlace(photo, toolId, values);
}

export function addTools(deps: Editing & WindowPorts & StraightLines): Tool[] {
  const { edit, added } = editHelpers(deps);

  /**
   * Adds a Lens correction that is to straighten the photo by itself: put on
   * it as it is given otherwise, looked at, and added with the sliders found
   * for it. What is given besides is added whatever is found.
   */
  const addStraightened = async (
    context: ToolContext,
    photoId: string | null,
    by: LensBy,
    given: FormValues,
    put: (
      values: FormValues,
    ) => (photo: PhotoDocument, others: string[]) => Edit<string> | null,
  ): Promise<ToolResult> => {
    const { upright: _by, ...rest } = given;
    const { photo, others } = photoOf(deps, context, photoId);
    const plain = put(rest)(photo.document, others);
    if (!plain) return edit(context, photo.id, () => null);
    const said = await deps.perspective(context, photo.id, by, {
      document: settle(photo.document, plain),
      lens: plain.result,
    });
    const found = 'found' in said && said.found.changes ? said.found : null;
    const why =
      'found' in said
        ? said.found.said && TOLD[said.found.said]
        : whyNot(said.problem, by);
    if (!found && !Object.keys(rest).length) {
      return edit(context, photo.id, () => null, undefined, {
        unchanged: `Nothing changed: ${why}`,
      });
    }
    return edit(
      context,
      photo.id,
      put(found ? stoodValues(rest, found) : rest),
      (after, made) => ({
        ...added(after, made),
        ...(why ? { note: found ? why : `Not straightened: ${why}` } : {}),
      }),
    );
  };

  return [
    tool({
      name: 'add_layer',
      title: 'Add an element on a layer',
      description:
        'Adds an element (help("elements"): text, a shape, a fill, an image, an adjustment …) by hand, as in Photoshop. Text, shapes, fills and images go on a layer: the one given, or a new one of their own. Adjustments and effects change all under them: on top, or in develop order with no layers yet. "layer:board" adds an empty layer (with layerId, a layer in that layer); "layer:raw" develops a RAW again from its camera data. Returns its stepId, its layerId and what changed.',
      scope: 'propose',
      readOnly: false,
      strict: false,
      input: z
        .object({
          photoId: PhotoId,
          toolId: z
            .string()
            .min(1)
            .describe(
              'Id of the element, "layer:<kind>": "layer:text" … (help("elements")).',
            ),
          values: Values,
          layerId: LayerId.describe(
            'groupId of the layer to put it on, from get_photo; null for a new layer (or, for an adjustment, the whole picture).',
          ),
        })
        .describe('The element, how it is set and where it goes.'),
      run: async ({ photoId, toolId, values, layerId }, context) => {
        const found = toolOf(toolId);
        const given = checked(found, values);
        // Camera RAW develops from the photo's RAW file, which the window reads.
        if (toolId === RAW_TOOL) {
          const { photo } = photoOf(deps, context, photoId);
          const ready = preparedOr(
            await cameraRawFlow(
              photo.document,
              deps.ports(context, photo.id),
              given,
            ),
            () =>
              'layer:raw needs a photo opened from a camera RAW file this device can read again.',
          );
          return edit(context, photo.id, ready.make, added);
        }
        // Named as the menu names what it is: a star is a Star, not the
        // first shape in the menu. An entry whose values differ is not it;
        // the one sharing the most is.
        const shared = (entry: { values?: FormValues }) => {
          let count = 0;
          for (const [key, value] of Object.entries(entry.values ?? {})) {
            if (!(key in given)) continue;
            if (given[key] !== value) return -1;
            count += 1;
          }
          return count;
        };
        const item = layerMenu
          .flatMap((group) => group.items)
          .filter((each) => each.toolId === toolId && shared(each) > 0)
          .sort((a, b) => shared(b) - shared(a))[0];
        const put =
          (values: FormValues) => (photo: PhotoDocument, others: string[]) => {
            // An empty layer on a layer is a layer in it, on top.
            if (toolId === BOARD_TOOL && layerId) {
              return addBoard(onLayer(photo, layerId), {
                name: nextLayerName(photo),
                values,
                others,
                parent: layerId,
              });
            }
            const index = layerId ? null : placeInPhoto(photo, toolId, values);
            return index === null
              ? addLayer(
                  layerId ? onLayer(photo, layerId) : unselected(photo),
                  { toolId, values, name: item?.name ?? found.name },
                  others,
                )
              : insertStep(unselected(photo), {
                  toolId,
                  index,
                  values,
                  others,
                });
          };
        const by = uprightAsked(toolId, given.upright);
        if (by) return addStraightened(context, photoId, by, given, put);
        return edit(context, photoId, put(given), (after, made) => ({
          ...added(after, made),
          ...unfocusedNote(after, made.result),
        }));
      },
    }),
    tool({
      name: 'paint',
      title: 'Paint',
      description:
        'Paints brush strokes, as Photoshop’s Brush tool with its Brush Settings: the tip (hardness, roundness, angle, spacing), flow and opacity, jitter, scatter, color dynamics, pen pressure, texture, wet edges, blend; a pencil is aliased. Onto the paint layer given, or new paint on a layer. Returns its stepId.',
      scope: 'propose',
      readOnly: false,
      strict: false,
      input: z
        .object({
          photoId: PhotoId,
          stepId: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'Paint layer (its stepId) to add to; null for new paint.',
            ),
          layerId: LayerId.describe(
            'For new paint: the layer (groupId) to put it on; null for a layer of its own.',
          ),
          brush: BrushInput.extend({
            preset: z
              .string()
              .optional()
              .describe(
                `A brush the photo keeps (swatches kind "brush"), by id or name, or one of the app’s: ${OUR_BRUSHES.map(({ id }) => id).join(', ')}. Its settings, these over them.`,
              ),
          }).nullable(),
          vector: z
            .enum([
              'pencil',
              'curvature',
              'magnetic',
              'shaper',
              'blob',
              'erase',
              'path_erase',
              'smooth',
              'join',
              'arc',
              'spiral',
              'grid',
              'polar_grid',
            ])
            .nullish()
            .describe(
              'Draw vectors instead of paint, as Illustrator: pencil (each stroke a path fitted to smooth curves, size its width, closed if it ends where it began; its pressure kept for a calligraphic brush varying by it), curvature (each stroke’s points are clicks: a smooth path through them, a point given twice a corner, closed if it ends where it began), magnetic (Photoshop’s Magnetic Pen: each stroke’s points are clicks joined along the strongest edges near the lines between them, a path of a few curves, closed if it ends where it began), shaper (each rough stroke the shape it means: line, rect, ellipse, polygon or triangle, true and editable; size its outline; what is no shape stays the line drawn), blob (filled shapes, joined with those of its color it touches), erase (cut out of the filled shapes and paths it crosses); on path layers’ lines, size the tool’s width: path_erase (the Path Eraser: the parts passed over taken away), smooth (the Smooth tool: smoother, fewer points; brush.smoothing how much), join (the Join tool: a scrub between two open ends joins them). brush.smoothing smooths the pencil. Line tools, a path from each stroke’s first and last points: arc (its ends), spiral (the middle, then where it starts), grid and polar_grid (the box they span); options in lines.',
            ),
          lines: z
            .object({
              slope: z.number().min(-100).max(100).optional(),
              closed: z.boolean().optional(),
              alongY: z.boolean().optional(),
              decay: z.number().min(5).max(150).optional(),
              segments: z.number().int().min(2).max(1000).optional(),
              clockwise: z.boolean().optional(),
              rows: z.number().int().min(0).optional(),
              columns: z.number().int().min(0).optional(),
              rowSkew: z.number().min(-100).max(100).optional(),
              columnSkew: z.number().min(-100).max(100).optional(),
              frame: z.boolean().optional(),
              rings: z.number().int().min(0).optional(),
              spokes: z.number().int().min(0).optional(),
              ringSkew: z.number().min(-100).max(100).optional(),
              spokeSkew: z.number().min(-100).max(100).optional(),
              fill: z
                .string()
                .regex(/^#[0-9a-fA-F]{6}$/)
                .optional(),
            })
            .nullish()
            .describe(
              'Line tools: arc slope (−100 in–100 out, 50 round), closed, alongY; spiral decay %, segments (quarter turns), clockwise; grid rows, columns, their skews, frame; polar_grid rings, spokes, their skews; fill what closes.',
            ),
          along: z
            .object({
              ids: z.array(z.string().min(1)).min(1),
              simulatePressure: z.boolean().optional(),
            })
            .nullish()
            .describe(
              'Stroke Path: the brush drawn along the outlines of these shapes and paths (stepIds, or layers for theirs) instead; strokes[0] gives size and color (its points any two numbers). simulatePressure fades each in and out.',
            ),
          liquify: z
            .object({
              tool: z.enum(VECTOR_LIQUIFY_TOOLS),
              intensity: z.number().min(1).max(100).optional(),
              rate: z.number().min(-180).max(180).optional(),
              complexity: z.number().int().min(0).max(15).optional(),
              detail: z.number().int().min(1).max(10).optional(),
              horizontal: z.number().min(0).max(100).optional(),
              vertical: z.number().min(0).max(100).optional(),
              seed: z.number().int().optional(),
              ids: z.array(z.string().min(1)).min(1).optional(),
            })
            .nullish()
            .describe(
              'Illustrator’s Liquify tools instead: each stroke drags the brush (size its width; one point a press) over the shapes and paths (shown, or ids), a shape reached made a path. warp pushes along, twirl turns (rate degrees, + clockwise), pucker draws in, bloat pushes out, scallop and crystallize add curves in or spikes out (complexity), wrinkle crumples (horizontal, vertical %, seed). intensity 50, detail 2.',
            ),
          symbols: z
            .object({
              action: z
                .enum([
                  'spray',
                  ...(SYMBOLISM_TOOLS as [SymbolismTool, ...SymbolismTool[]]),
                ])
                .describe(
                  'spray lays copies along the strokes (a new set, or into stepId); the others work on the copies of the set stepId under them.',
                ),
              of: z
                .string()
                .nullable()
                .describe(
                  'spray, a new set: the layer to copy (stepId or groupId).',
                ),
              density: z
                .number()
                .min(1)
                .max(10)
                .nullable()
                .describe('spray: 1–10.'),
              symbolSize: z
                .number()
                .min(0.1)
                .max(100)
                .nullable()
                .describe(
                  'spray: copy height, % of the shorter side; half the stroke.',
                ),
              intensity: z.number().min(1).max(10).nullable().describe('1–10.'),
              reverse: z
                .boolean()
                .nullable()
                .describe('Apart, smaller, unstained, less faded.'),
              color: z
                .string()
                .regex(/^#[0-9a-fA-F]{6}$/)
                .nullable()
                .describe('stain: #rrggbb.'),
            })
            .nullish()
            .describe(
              'Illustrator’s Symbol Sprayer and symbolism tools (shift, scrunch, size, spin, stain, screen, remove), stroke size the brush.',
            ),
          symmetry: z
            .object({
              kind: z.enum(
                SYMMETRY_KINDS.filter((kind) => kind !== 'none') as [
                  SymmetryKind,
                  ...SymmetryKind[],
                ],
              ),
              x: z.number().optional().describe('Its middle, 0–1; 0.5.'),
              y: z.number().optional(),
              angle: z.number().min(-180).max(180).optional(),
              segments: z
                .number()
                .int()
                .min(MIN_SEGMENTS)
                .max(MAX_SEGMENTS)
                .optional()
                .describe('radial, mandala: 6.'),
              size: z
                .number()
                .min(0.01)
                .optional()
                .describe(
                  'circle’s radius, wavy’s length, spiral’s and parallel’s gap: of the shorter side, 0.25.',
                ),
            })
            .nullish()
            .describe('Each stroke is painted again across this.'),
          inside: z
            .boolean()
            .nullish()
            .describe('Paint only inside what is selected (select_area).'),
          strokes: z
            .array(
              strokeInput({
                color: z
                  .string()
                  .regex(/^#[0-9a-fA-F]{6}$/)
                  .nullable()
                  .describe('#rrggbb; null for black.'),
                erase: z
                  .boolean()
                  .nullable()
                  .describe('True erases paint on this layer.'),
                pressure: PressureInput.nullable(),
                tilt: TiltInput.nullable().optional(),
                ...AUTO_MASK_FIELDS,
                ...SAMPLE_ONCE,
              }).describe('One stroke.'),
            )
            .min(1)
            .describe('In the order painted.'),
        })
        .describe('Where to paint, the brush and the strokes.'),
      run: async (
        {
          photoId,
          stepId,
          layerId,
          brush,
          vector,
          lines,
          along,
          liquify,
          symbols,
          symmetry,
          inside,
          strokes,
        },
        context,
      ) => {
        if (liquify) {
          const { id, frame } = photoOf(deps, context, photoId).photo;
          let last = null;
          for (const { points, size } of strokes) {
            const xy: { x: number; y: number }[] = [];
            for (let i = 0; i + 1 < points.length; i += 2) {
              xy.push({ x: points[i], y: points[i + 1] });
            }
            last = await edit<string[]>(
              context,
              id,
              (now) =>
                liquifyPaths(now, { ...liquify, points: xy, size }, frame),
              (_after, made): JsonObject => ({ stepIds: made.result }),
              { unchanged: 'The brush reaches no shape or path it moves.' },
            );
          }
          return last as NonNullable<typeof last>;
        }
        if (symbols) {
          const { id, frame } = photoOf(deps, context, photoId).photo;
          const { action } = symbols;
          if (action !== 'spray' && !stepId) {
            throw new Error(
              `${action} works on a symbol set: give its stepId.`,
            );
          }
          // Every stroke on the one before, one undo.
          const make = (photo: PhotoDocument, others: string[]) => {
            let now = photo;
            let set = stepId ?? undefined;
            let label: string | null = null;
            let made = false;
            for (const { points, size } of strokes) {
              const xy: { x: number; y: number }[] = [];
              for (let i = 0; i + 1 < points.length; i += 2) {
                xy.push({ x: points[i], y: points[i + 1] });
              }
              const next: Edit<unknown> | null =
                action === 'spray'
                  ? sprayLayerSymbols(
                      now,
                      {
                        of: symbols.of ?? '',
                        points: xy,
                        size,
                        ...(symbols.density
                          ? { density: symbols.density }
                          : {}),
                        ...(symbols.symbolSize
                          ? { symbolSize: symbols.symbolSize }
                          : {}),
                      },
                      others,
                      frame,
                      set,
                    )
                  : applySymbolism(
                      now,
                      set as string,
                      action,
                      {
                        points: xy,
                        size,
                        ...(symbols.intensity
                          ? { intensity: symbols.intensity }
                          : {}),
                        reverse: symbols.reverse === true,
                        ...(symbols.color ? { color: symbols.color } : {}),
                      },
                      frame,
                    );
              if (!next) continue;
              if (action === 'spray') set = next.result as string;
              label ??= next.label;
              made = true;
              now = {
                ...now,
                steps: next.steps,
                groups: next.groups ?? now.groups,
                selection: next.selection,
              };
            }
            return made
              ? {
                  label: label as string,
                  steps: now.steps,
                  groups: now.groups,
                  selection: now.selection,
                  result: set ?? '',
                }
              : null;
          };
          return edit(
            context,
            id,
            make,
            (_after, made) => ({ stepId: made.result }),
            {
              unchanged:
                action === 'spray'
                  ? 'Nothing sprayed: give "of" (the layer to copy) or a symbol set as stepId.'
                  : 'No copies of that set under the strokes changed.',
            },
          );
        }
        if (vector) {
          const id = photoOf(deps, context, photoId).photo.id;
          let last = null;
          for (const { points, size, color, pressure } of strokes) {
            const xy = [];
            for (let i = 0; i + 1 < points.length; i += 2) {
              xy.push({ x: points[i], y: points[i + 1] });
            }
            // What the pen said, kept along a pencil's path.
            const pressed = xy.map((point, i) =>
              pressure?.[i] === undefined
                ? point
                : { ...point, pressure: pressure[i] },
            );
            if (
              vector === 'arc' ||
              vector === 'spiral' ||
              vector === 'grid' ||
              vector === 'polar_grid'
            ) {
              const { frame } = deps.ports(context, id);
              const [a, b] = [xy[0], xy[xy.length - 1]];
              const box = {
                x: Math.min(a.x, b.x),
                y: Math.min(a.y, b.y),
                width: Math.abs(b.x - a.x),
                height: Math.abs(b.y - a.y),
              };
              const { fill, ...options } = lines ?? {};
              const look = {
                color: color ?? '#000000',
                width: Math.min(10, size),
                ...(fill ? { fill } : {}),
                ...options,
              };
              const input: LineToolInput =
                vector === 'arc'
                  ? { ...look, tool: 'arc', from: a, to: b }
                  : vector === 'spiral'
                    ? { ...look, tool: 'spiral', center: a, start: b }
                    : vector === 'grid'
                      ? { ...look, tool: 'grid', box }
                      : { ...look, tool: 'polar-grid', box };
              last = await edit<string>(
                context,
                id,
                (now, others) => drawLines(now, input, frame, others),
                (_after, made): JsonObject => ({ stepId: made.result }),
                {
                  unchanged:
                    'A line tool needs a stroke whose first and last points are apart.',
                },
              );
              continue;
            }
            if (
              vector === 'path_erase' ||
              vector === 'smooth' ||
              vector === 'join'
            ) {
              const { frame } = deps.ports(context, id);
              const drag = { points: xy, size };
              last = await edit<string | string[]>(
                context,
                id,
                (now) =>
                  vector === 'path_erase'
                    ? erasePaths(now, drag, frame)
                    : vector === 'smooth'
                      ? smoothPaths(
                          now,
                          { ...drag, smooth: brush?.smoothing ?? 50 },
                          frame,
                        )
                      : joinAlong(now, drag, frame),
                (_after, made): JsonObject =>
                  typeof made.result === 'string'
                    ? { stepId: made.result }
                    : { stepIds: made.result as string[] },
                {
                  unchanged:
                    vector === 'join'
                      ? 'The stroke passes near fewer than two open ends of paths.'
                      : 'The stroke passes over no path it changes.',
                },
              );
              continue;
            }
            const now = photoOf(deps, context, id).photo.document;
            const ports = deps.ports(context, id);
            const paint = color ?? '#000000';
            const [first, end] = [xy[0], xy[xy.length - 1]];
            const loops =
              xy.length > 2 &&
              Math.hypot(end.x - first.x, end.y - first.y) <= 0.02;
            const flow =
              vector === 'magnetic'
                ? await magneticPenFlow(
                    now,
                    {
                      points: loops ? xy.slice(0, -1) : xy,
                      color: paint,
                      stroke: Math.min(10, size),
                      closed: loops,
                    },
                    ports,
                  )
                : vector === 'curvature'
                  ? await curvatureFlow(
                      now,
                      { points: xy, color: paint, width: Math.min(10, size) },
                      ports,
                    )
                  : vector === 'pencil'
                    ? await pencilFlow(
                        now,
                        {
                          points: pressed,
                          color: paint,
                          width: Math.min(10, size),
                          smooth: brush?.smoothing ?? 50,
                        },
                        ports,
                      )
                    : vector === 'shaper'
                      ? await shaperFlow(
                          now,
                          {
                            points: xy,
                            color: paint,
                            width: Math.min(10, size),
                          },
                          ports,
                        )
                      : vector === 'blob'
                        ? await blobBrushFlow(
                            now,
                            { points: xy, color: paint, size },
                            ports,
                          )
                        : await eraseShapesFlow(
                            now,
                            { points: xy, size },
                            ports,
                          );
            const ready = preparedOr<unknown>(flow, ({ problem }) =>
              problem === 'empty'
                ? vector === 'shaper'
                  ? 'The stroke is no shape and is over no filled shape: close it round, or draw it nearly straight.'
                  : 'The stroke crosses no filled shape or path.'
                : 'A stroke needs two or more points.',
            );
            last = await edit(
              context,
              id,
              ready.make,
              (_after, made): JsonObject =>
                typeof made.result === 'string'
                  ? { stepId: made.result }
                  : Array.isArray(made.result)
                    ? { stepIds: made.result as string[] }
                    : {},
            );
          }
          return last as NonNullable<typeof last>;
        }
        let tip = brush;
        if (brush?.preset) {
          const { photo } = photoOf(deps, context, photoId);
          const style =
            brushPreset(photo.document, brush.preset)?.style ??
            ourBrush(brush.preset)?.brush;
          if (!style) {
            throw new Error(
              `The photo keeps no brush ${brush.preset}, and the app has none by that id.`,
            );
          }
          const { preset: _preset, ...rest } = brush;
          const short = Math.min(photo.frame.width, photo.frame.height);
          tip = { ...brushOnPhoto(style, short), ...rest };
        }
        if (along) {
          const { id, frame } = photoOf(deps, context, photoId).photo;
          const [{ size, color }] = strokes;
          return edit(
            context,
            id,
            (photo, others) => {
              const made = strokePath(
                stepId
                  ? photo
                  : layerId
                    ? onLayer(photo, layerId)
                    : unselected(photo),
                {
                  ids: along.ids,
                  color: color ?? '#000000',
                  size,
                  ...(tip ? { brush: tip as StrokePathInput['brush'] } : {}),
                  simulatePressure: along.simulatePressure === true,
                  ...(stepId ? { into: stepId } : {}),
                },
                frame,
                others,
              );
              if (!made && stepId) {
                throw new Error(
                  `${stepId} is not a paint layer, or nothing named has an outline.`,
                );
              }
              return made;
            },
            added,
            { unchanged: 'Nothing named is a shape or path.' },
          );
        }
        const within = inside
          ? photoOf(deps, context, photoId).photo.document.area
          : null;
        if (inside && !within) {
          throw new Error('Nothing is selected: select_area first.');
        }
        const across = normalizeSymmetry(symmetry);
        const given = strokes
          .map(
            ({
              points,
              size,
              color,
              erase,
              pressure,
              tilt,
              autoMask,
              sampleOnce,
              contiguous,
            }) =>
              normalizeStroke({
                points,
                size,
                color: color ?? '#000000',
                erase: erase === true,
                pressure,
                tilt,
                brush: tip ?? {},
                autoMask,
                sampleOnce,
                contiguous,
              }),
          )
          .filter((stroke): stroke is Stroke => stroke !== null)
          .map((stroke) => ({
            ...stroke,
            ...(across ? { symmetry: across } : {}),
            ...(within ? { within } : {}),
          }));
        return edit(
          context,
          photoId,
          (photo, others) => {
            if (!stepId) {
              return addLayer(
                layerId ? onLayer(photo, layerId) : unselected(photo),
                {
                  toolId: 'layer:paint',
                  values: { strokes: given },
                  name: 'Paint',
                },
                others,
              );
            }
            const step = photo.steps.find((each) => each.id === stepId);
            const made =
              step?.toolId === 'layer:paint'
                ? addStrokes(photo, stepId, given)
                : null;
            if (!made) {
              throw new Error(
                `${stepId} is not a paint layer. Give null to paint a new one.`,
              );
            }
            return { ...made, result: stepId };
          },
          added,
        );
      },
    }),
  ];
}
