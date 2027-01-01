// Vectors as tools: combining shapes (and the Pathfinder's pieces), a
// path's points, Object › Path (outline stroke, offset, simplify, smooth),
// Image Trace, and
// SVG drawings brought in as layers (through open_image). Text into shapes
// is `layer`'s to_path (layer.ts).
// Edits go to the window as every other edit does; opening an SVG as a new
// photo is done at once.

import {
  jsonResult,
  type Tool,
  type ToolContext,
  tool,
} from '@photo/director-mcp';
import {
  addAnchorPoints,
  averagePoints,
  type BlendSpacing,
  blendSteps,
  changeLiveBlend,
  cleanUp,
  combineFlow,
  createGradientMesh,
  createTrimMarks,
  divideBelowFlow,
  type Edit,
  editPathPoints,
  endLiveBlend,
  expandAppearance,
  expandLivePaint,
  type Flow,
  type FlowProblem,
  importSvgLayers,
  isFlowProblem,
  isLivePaintStep,
  joinPaths,
  knifeFlow,
  liveBlendOf,
  MAX_BLEND_STEPS,
  makeCompoundPath,
  makeLiveBlend,
  makeLivePaint,
  makeWithTopObject,
  offsetFlow,
  outlineStrokeFlow,
  type PathPointEdit,
  type PhotoDocument,
  paintFace,
  partInFront,
  pathfinderFlow,
  pathStepOf,
  recolorSteps,
  releaseCompoundPath,
  releaseLivePaint,
  shapeBuilderFlow,
  simplifyFlow,
  smoothFlow,
  splitIntoGrid,
  strokeEdge,
  svgPictures,
  traceFlow,
} from '@photo/doc';
import {
  isTraceStopped,
  LINE_JOINS,
  MAX_LIVE_PAINT_GAP,
  MAX_OUTLINE_WIDTH,
  MIN_TRACE_COLORS,
  PATH_OPS,
  PATHFINDER_OPS,
  type PathEnd,
  type PathfinderOp,
  readSvg,
  TRACE_COLORS,
  TRACE_DETAIL,
  TRACE_PRESETS,
} from '@photo/engine';
import { z } from 'zod';
import { FaceFillInput } from '../schema';
import type { Editing, PhotoOpening, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { PhotoId, photoOf } from './target';

/** Points in 0–1 of the picture, given flat: x, y, x, y… */
const Gathers = z.object({
  start: z
    .number()
    .min(-100)
    .max(100)
    .describe('At `from`: 0 even, 100 gathered there, -100 spread.'),
  end: z.number().min(-100).max(100).describe('At `to`, the same.'),
});
const FlatPoints = z.array(z.number().min(0).max(1));
const pointsOf = (flat: readonly number[]) =>
  Array.from({ length: Math.floor(flat.length / 2) }, (_, i) => ({
    x: flat[i * 2],
    y: flat[i * 2 + 1],
  }));

/** Which end of an open subpath `point` is: its first or its last. */
function endOf(count: number | undefined, point: number): PathEnd | null {
  if (!count) return null;
  if (point === 0) return 'start';
  return point === count - 1 ? 'end' : null;
}

/** The point an action needs; 0 for the ones that need none. */
function needPointIf(action: string, point: number | null): number {
  if (
    ['add_point', 'delete_point', 'cut', 'smooth', 'corner'].includes(action)
  ) {
    if (point === null) throw new Error(`${action} needs the point.`);
    return point;
  }
  return 0;
}

const COMBINE_OPS = [
  ...PATH_OPS,
  ...PATHFINDER_OPS,
  'live_paint',
  'envelope',
  'compound',
] as const;

const isPathfinder = (op: string): op is PathfinderOp =>
  (PATHFINDER_OPS as readonly string[]).includes(op);

/** A path operation's problem in the agent's words. */
function pathProblem(stepId: string, problem: FlowProblem): string {
  switch (problem.problem) {
    case 'nothing':
      return `${stepId} is not a shape or path this works on (outline_stroke needs an outline; offset a distance). get_photo shows the steps.`;
    case 'empty':
      return 'Nothing would be left of it, so nothing changed.';
    case 'too-long':
      return 'It would have more points than one path holds.';
    default:
      return 'It could not be done.';
  }
}

/**
 * SVG markup brought in as layers, as opening an .svg does (open_image):
 * a new photo, made at once, or onto `photoId` as an edit.
 */
export async function bringSvg(
  deps: Editing & Pick<PhotoOpening, 'openSvg' | 'svgAssets'>,
  context: ToolContext,
  svg: { name: string; text: string; photoId: string | null },
) {
  const drawing = readSvg(svg.text);
  if (svg.photoId === null) {
    const opened = await deps.openSvg(context, svg);
    return jsonResult({
      photoId: opened.photoId,
      layerIds: opened.layerIds,
      skipped: opened.skipped,
      // Larger than a canvas holds yet: it opened smaller, said so.
      ...(opened.fitted
        ? {
            openedSmaller: `It is ${Math.round(opened.fitted.width)} × ${Math.round(opened.fitted.height)} px; it opened at the largest canvas, its vectors scaled to fit.`,
          }
        : {}),
    });
  }
  const { photo } = photoOf(deps, context, svg.photoId);
  const hrefs = svgPictures(drawing);
  const assets = hrefs.length ? await deps.svgAssets(context, hrefs) : {};
  const name = svg.name.replace(/\.svg$/i, '').trim() || 'Drawing';
  return editHelpers(deps).edit(
    context,
    photo.id,
    (document) => {
      const made = importSvgLayers(document, drawing, {
        frame: photo.frame,
        name,
        assets,
      });
      if (made) return made;
      throw new Error(
        `Nothing in it could come in${drawing.skipped.length ? `: ${drawing.skipped.join(', ')}` : ''}.`,
      );
    },
    (_after, made) => ({
      layerIds: made.result.layerIds,
      skipped: drawing.skipped,
    }),
  );
}

/** What the agent is told when the person stopped its trace. */
const TRACE_STOPPED_SAID =
  'The trace was stopped in the window (Cancel); nothing was added.';

/** The most paths a trace's reply lists one by one; past it, it counts them. */
const TRACE_LISTED = 24;

export function vectorTools(deps: Editing & WindowPorts): Tool[] {
  const { edit, added } = editHelpers(deps);
  return [
    tool({
      name: 'combine_shapes',
      title: 'Combine shapes',
      description:
        'Illustrator’s Pathfinder on two or more filled shapes and paths. One path in the bottom one’s place and style: "unite" joins them, "subtract" takes the ones in front away from the bottom one, "intersect" keeps where all overlap, "exclude" keeps where only one is (returns stepId). Pieces on the bottom one’s layer (returns stepIds): "divide" every face in the color of the one on top there, "trim" the visible parts without outlines, "merge" trim joining touching ones of a color, "crop" the parts inside the front one, "minus_back" the front one less those behind, "outline" each face’s edges as thin lines. The others go. "live_paint" (Make Live Paint) makes them, open lines too (one will do), one Live Paint in the bottom one’s place: faces wherever they close a region off, filled as the fills over them were, edges between crossings stroked as they were (a Live Paint among them merges in, its paint kept); path_ops paint_face and paint_edge paint it (returns stepId). "envelope" (Make with Top Object) bends the others into the top one’s outline, together, and it goes (returns stepIds; set_values warp "none" releases). "compound" (Make Compound Path) puts their outlines in one even-odd path as they are, holes where they overlap (returns stepId; path_ops release undoes). A layer’s groupId stands for what is on it; lines, hidden and locked ones are left out.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          ids: z
            .array(
              z
                .string()
                .min(1)
                .describe('A stepId or groupId, from get_photo.'),
            )
            .min(1)
            .describe('The shapes and paths to combine.'),
          op: z.enum(COMBINE_OPS).describe('How to combine them.'),
          keepLines: z
            .boolean()
            .nullish()
            .describe(
              'live_paint: the lines stay the layers they are, drawn as they were (a brush, a pen’s weight, dashes), and the paint goes on a layer under them.',
            ),
          gap: z
            .number()
            .min(0)
            .max(MAX_LIVE_PAINT_GAP)
            .nullish()
            .describe(
              'live_paint: ends this near another line still close a face off, in % of the photo’s shorter side.',
            ),
        })
        .describe('The shapes, and how to combine them.'),
      run: async ({ photoId, ids, op, keepLines, gap }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        if (op === 'envelope') {
          return edit(
            context,
            photo.id,
            (now) => makeWithTopObject(now, ids),
            (_after, made) => ({ stepIds: made.result }),
            {
              unchanged:
                'No envelope: the top one needs a closed outline, and shapes or paths under it, shown and not locked.',
            },
          );
        }
        if (op === 'compound') {
          return edit(
            context,
            photo.id,
            (now) => makeCompoundPath(now, ids, photo.frame),
            added,
            {
              unchanged:
                'No compound path: it takes two or more filled shapes or paths, shown and not locked.',
            },
          );
        }
        if (op === 'live_paint') {
          return edit(
            context,
            photo.id,
            (now) =>
              makeLivePaint(now, ids, photo.frame, {
                keep: keepLines ?? false,
                gap: gap ?? undefined,
              }),
            added,
            {
              unchanged:
                'No live paint: none of these is a shape or path that is shown and not locked.',
            },
          );
        }
        const ports = deps.ports(context, photo.id);
        const flow: Flow<string | string[]> = isPathfinder(op)
          ? await pathfinderFlow(photo.document, ids, op, ports)
          : await combineFlow(photo.document, ids, op, ports);
        if (isFlowProblem(flow) && flow.problem === 'empty') {
          return jsonResult({
            changed: false,
            photoId: photo.id,
            note: 'Nothing would be left, so nothing changed.',
          });
        }
        const ready = preparedOr(
          flow,
          (problem) =>
            `Combining takes two or more filled shapes or paths that are shown and not locked; ${problem.problem === 'too-few' ? problem.count : 0} of these are.`,
        );
        return edit(context, photo.id, ready.make, (after, made) =>
          Array.isArray(made.result)
            ? { stepIds: made.result }
            : added(after, { ...made, result: made.result }),
        );
      },
    }),
    tool({
      name: 'path_ops',
      title: 'Path operations',
      description:
        'Illustrator’s Object › Path on one shape or path: "outline_stroke" makes its outline (ends, corners, dashes, arrowheads) a filled path of its own above it, the shape keeping its fill (an unfilled one is replaced); "offset" a copy grown (distance > 0) or shrunk all round, under it; "simplify" refits it with fewer points within the tolerance; "smooth" makes every point smooth; "expand" bakes its live effects, warp and brush (values effects, warp, brushType) into plain paths, one per copy, and its 3D (threeD) into one path per face in its lit color; "mesh" (Create Gradient Mesh) puts a gradient mesh of its fill over it, clipped by it (`columns` × `rows` points, `highlight` white to the center or edge), its points and colors then set_values’ mesh. A shape becomes a path in its box. Returns the path’s stepId (expand: stepIds; mesh: the mesh’s). On a Live Paint (combine_shapes live_paint), the Live Paint Bucket: "paint_face" fills the face at `at` with `color` (null empties it; `fill` makes it a gradient or a pattern), "paint_edge" strokes the edge nearest `at` (`color`, `width`; 0 hides it); its gap is set_values’ gap; "expand" makes each painted face and stroked edge a path (stepIds); "release" gives the paths back, outlined, unfilled (stepIds). On a path, "release" (Release Compound Path) makes each subpath a path (stepIds). The rest of Object › Path: "add_points" puts a point in the middle of every segment (Add Anchor Points); "split_grid" turns it into `rows` × `columns` rectangles filling its bounds, `distance` (% of the shorter side) apart, `guides` at their edges (stepIds); "divide_below" cuts the filled shapes under it into the parts inside and outside it, and it goes (stepIds); "clean_up" (stepId null) takes stray points, shapes that paint nothing and empty text out of the photo (the ids). "trim_marks" (Create Trim Marks) draws cut marks outside the corners of a layer or board (stepId), or of everything drawn (null), as a path on top in `color` (black), `japanese` doubled at the bleed with crosses mid-side (stepId).',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          stepId: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'A shape or path layer; null for clean_up and trim_marks.',
            ),
          action: z
            .enum([
              'outline_stroke',
              'offset',
              'simplify',
              'smooth',
              'expand',
              'mesh',
              'paint_face',
              'paint_edge',
              'release',
              'add_points',
              'split_grid',
              'divide_below',
              'clean_up',
              'trim_marks',
            ])
            .describe('What to do.'),
          distance: z
            .number()
            .min(-50)
            .max(50)
            .nullable()
            .describe(
              'offset: % of the shorter side, < 0 shrinks; split_grid: the gutter.',
            ),
          join: z
            .enum(LINE_JOINS)
            .nullable()
            .describe('offset: the corners; null: round.'),
          tolerance: z
            .number()
            .min(0.01)
            .max(10)
            .nullable()
            .describe('simplify: % of the shorter side; null: 0.2.'),
          columns: z.number().int().min(1).nullable(),
          rows: z
            .number()
            .int()
            .min(1)
            .nullable()
            .describe(
              'mesh: points down, 2 or more; null: 4 (columns too). split_grid: rectangles down.',
            ),
          guides: z
            .boolean()
            .nullable()
            .describe('split_grid: guides at the edges.'),
          highlight: z
            .object({
              to: z.enum(['center', 'edge']),
              amount: z.number().min(0).max(100),
            })
            .nullable()
            .describe('mesh: white toward the center or the edges.'),
          at: z
            .object({
              x: z.number().min(0).max(1),
              y: z.number().min(0).max(1),
            })
            .nullable()
            .describe('paint_*: where, 0–1 of the picture.'),
          color: z
            .string()
            .regex(/^#[0-9a-fA-F]{6}$/)
            .nullable()
            .describe(
              'paint_*: #rrggbb; null empties a face. trim_marks: their color.',
            ),
          fill: FaceFillInput.nullish().describe(
            'paint_face: a gradient or a pattern from `color`: a shape’s fill values, such as { fillStyle: "gradient", fillEnd, fillAngle }.',
          ),
          japanese: z
            .boolean()
            .nullish()
            .describe('trim_marks: Japanese crop marks.'),
          width: z
            .number()
            .min(0)
            .max(MAX_OUTLINE_WIDTH)
            .nullable()
            .describe('paint_edge: % of the shorter side; 0 hides it.'),
        })
        .describe('The shape, and what to do.'),
      run: async (
        {
          photoId,
          stepId,
          action,
          distance,
          join,
          tolerance,
          columns,
          rows,
          highlight,
          at,
          color,
          fill,
          width,
          guides,
          japanese,
        },
        context,
      ) => {
        const { photo } = photoOf(deps, context, photoId);
        if (action === 'trim_marks') {
          return edit(
            context,
            photo.id,
            (now, others) =>
              createTrimMarks(
                now,
                photo.frame,
                stepId === null ? undefined : [stepId],
                { color: color ?? undefined, japanese: japanese ?? false },
                others,
              ),
            (_after, made) => ({ stepId: made.result }),
            { unchanged: 'Nothing is drawn there to mark.' },
          );
        }
        if (action === 'clean_up') {
          return edit(
            context,
            photo.id,
            (now) => cleanUp(now),
            (_after, made) => ({ ids: made.result }),
            { unchanged: 'Nothing to clean up.' },
          );
        }
        if (stepId === null) throw new Error(`${action} needs the stepId.`);
        if (action === 'add_points' || action === 'split_grid') {
          const short = Math.min(photo.frame.width, photo.frame.height);
          return edit(
            context,
            photo.id,
            (now) =>
              action === 'add_points'
                ? addAnchorPoints(now, [stepId], photo.frame)
                : splitIntoGrid(
                    now,
                    [stepId],
                    {
                      rows: rows ?? 1,
                      columns: columns ?? 1,
                      gutter: ((distance ?? 0) / 100) * short,
                      guides: guides ?? false,
                    },
                    photo.frame,
                  ),
            (_after, made) => ({ stepIds: made.result }),
            {
              unchanged: `Nothing changed: ${stepId} is no shape or path, is locked, or the gutters leave no room.`,
            },
          );
        }
        if (action === 'divide_below') {
          const ready = preparedOr(
            await divideBelowFlow(
              photo.document,
              stepId,
              deps.ports(context, photo.id),
            ),
            (problem) => pathProblem(stepId, problem),
          );
          return edit(context, photo.id, ready.make, (_after, made) => ({
            stepIds: made.result,
          }));
        }
        if (
          action === 'mesh' &&
          ((columns !== null && columns < 2) || (rows !== null && rows < 2))
        ) {
          throw new Error('mesh takes at least 2 columns and rows.');
        }
        const live = isLivePaintStep(
          photo.document.steps.find((step) => step.id === stepId),
        );
        if (action === 'paint_face' || action === 'paint_edge') {
          if (!live) {
            throw new Error(
              `${stepId} is no Live Paint: combine_shapes live_paint makes one.`,
            );
          }
          if (!at) throw new Error(`${action} needs the point (at).`);
          return edit(
            context,
            photo.id,
            (now) =>
              action === 'paint_face'
                ? paintFace(now, stepId, { at, color, fill }, photo.frame)
                : strokeEdge(
                    now,
                    stepId,
                    {
                      at,
                      ...(color === null ? {} : { color }),
                      ...(width === null ? {} : { width }),
                    },
                    photo.frame,
                  ),
            () => ({ stepId }),
            {
              unchanged:
                action === 'paint_face'
                  ? 'Nothing changed: no face is there, or it is painted so already.'
                  : 'Nothing changed: no edge is near there.',
            },
          );
        }
        if (live && (action === 'expand' || action === 'release')) {
          return edit(
            context,
            photo.id,
            (now) =>
              action === 'expand'
                ? expandLivePaint(now, stepId, photo.frame)
                : releaseLivePaint(now, stepId, photo.frame),
            (_after, made) => ({ stepIds: made.result }),
            { unchanged: 'Nothing to expand: nothing in it is painted.' },
          );
        }
        if (action === 'release') {
          return edit(
            context,
            photo.id,
            (now) => releaseCompoundPath(now, stepId, photo.frame),
            (_after, made) => ({ stepIds: made.result }),
            {
              unchanged: `Nothing to release: ${stepId} is no path of two or more parts, or is locked.`,
            },
          );
        }
        if (action === 'mesh') {
          return edit(
            context,
            photo.id,
            (now) =>
              createGradientMesh(now, stepId, {
                columns: columns ?? undefined,
                rows: rows ?? undefined,
                highlight: highlight ?? undefined,
              }),
            (_after, made) => ({ stepId: made.result }),
            { unchanged: `No gradient mesh: ${stepId} is no shape or path.` },
          );
        }
        if (action === 'expand') {
          return edit(
            context,
            photo.id,
            (now) => expandAppearance(now, stepId, photo.frame),
            (_after, made) => ({ stepIds: made.result }),
            {
              unchanged: `Nothing to expand: ${stepId} has no live effects, warp, brush that draws vectors or 3D.`,
            },
          );
        }
        const ports = deps.ports(context, photo.id);
        const document = photo.document;
        let flow: Flow<string>;
        if (action === 'outline_stroke') {
          flow = await outlineStrokeFlow(document, stepId, ports);
        } else if (action === 'offset') {
          if (distance === null) throw new Error('offset needs the distance.');
          flow = await offsetFlow(
            document,
            stepId,
            { distance, join: join ?? 'round' },
            ports,
          );
        } else if (action === 'simplify') {
          flow = await simplifyFlow(
            document,
            stepId,
            { tolerance: tolerance ?? 0.2 },
            ports,
          );
        } else {
          flow = await smoothFlow(document, stepId, ports);
        }
        const ready = preparedOr(flow, (problem) =>
          pathProblem(stepId, problem),
        );
        return edit(context, photo.id, ready.make, added);
      },
    }),
    tool({
      name: 'trace',
      title: 'Image Trace',
      description:
        'Traces the photo as it shows, or one layer alone (from), into filled vector paths on a new layer on top, as Illustrator’s Image Trace: logo (flat art, few colors), sketch (black lines and ink), photo (a poster of flat color regions). Each color is one path, each a little under those over it; a white ground is a path too, remove it if not wanted. Traced on the device. A large photo can take a minute; canceling the call stops it. Returns the new layerId and each path’s stepId and fill.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          preset: z.enum(TRACE_PRESETS).describe('What the picture is.'),
          colors: z
            .number()
            .int()
            .min(MIN_TRACE_COLORS)
            .nullable()
            .describe(
              `The most colors; null for ${TRACE_COLORS.logo}: a logo gets as many as it has, up to that. Not for sketch.`,
            ),
          detail: z
            .number()
            .min(0)
            .max(100)
            .nullable()
            .describe(
              `How closely it follows the picture: less is fewer points; null for ${TRACE_DETAIL}.`,
            ),
          speck: z
            .number()
            .min(0)
            .nullable()
            .describe(
              'Dots narrower than this many pixels are left out; null for what suits the picture.',
            ),
          from: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'A stepId or layer groupId traced alone; null for what shows.',
            ),
        })
        .describe('What to trace, and how.'),
      run: async (
        { photoId, preset, colors, detail, speck, from },
        context,
      ) => {
        const { photo } = photoOf(deps, context, photoId);
        let flow: Awaited<ReturnType<typeof traceFlow>>;
        try {
          flow = await traceFlow(
            photo.document,
            {
              preset,
              ...(colors === null ? {} : { colors }),
              ...(detail === null ? {} : { detail }),
              ...(speck === null ? {} : { speck }),
              ...(from === null ? {} : { from }),
            },
            // The call's signal reaches the trace: canceling the call stops it.
            deps.ports(context, photo.id),
          );
        } catch (error) {
          // Stopped in the window (its Cancel), not by this call.
          if (isTraceStopped(error)) throw new Error(TRACE_STOPPED_SAID);
          throw error;
        }
        const ready = preparedOr(flow, (problem) =>
          problem.problem === 'nothing'
            ? `There is no layer ${from}.`
            : 'Nothing was traced: the picture is empty there.',
        );
        return edit(
          context,
          photo.id,
          ready.make,
          (after, made) => {
            const { layerId, stepIds } = made.result;
            const fillOf = (stepId: string) =>
              String(
                after.steps.find((step) => step.id === stepId)?.values.fill,
              );
            return {
              layerId,
              // Which path is which color, e.g. to remove a white ground; a
              // trace of many is counted, its paths read with get_photo.
              ...(stepIds.length <= TRACE_LISTED
                ? {
                    paths: stepIds.map((stepId) => ({
                      stepId,
                      fill: fillOf(stepId),
                    })),
                  }
                : {
                    pathCount: stepIds.length,
                    colors: new Set(stepIds.map(fillOf)).size,
                    paths:
                      'get_photo lists them, a line each; select with same "fill" picks every path of one color.',
                  }),
            };
          },
          { addedSaid: true },
        );
      },
    }),
    tool({
      name: 'edit_path',
      title: 'Edit path points',
      description:
        'A path layer’s points, or a Live Paint’s (get_photo with its stepId lists them): add_point, delete_point, cut there, join an open end to `with`’s, reverse, close, open; smooth a point (its handles in one line) or make it a corner (no handles); average moves `points` (of any path layers) to where they are on average, along `axis`.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          stepId: z.string().min(1).describe('A path layer.'),
          action: z
            .enum([
              'add_point',
              'delete_point',
              'cut',
              'join',
              'reverse',
              'close',
              'open',
              'smooth',
              'corner',
              'average',
            ])
            .describe('What to do.'),
          subpath: z
            .number()
            .min(0)
            .nullable()
            .describe('From 0; null: 0 (reverse: all).'),
          point: z
            .number()
            .min(0)
            .nullable()
            .describe('From 0; add_point 1.5: halfway from 1 to 2.'),
          with: z
            .object({
              stepId: z.string().min(1).describe('A path layer.'),
              subpath: z.number().min(0).describe('Subpath.'),
              point: z.number().min(0).describe('Open end.'),
            })
            .nullable()
            .describe('join: the other.'),
          points: z
            .array(
              z.object({
                stepId: z.string().min(1),
                subpath: z.number().int().min(0),
                point: z.number().int().min(0),
              }),
            )
            .nullable()
            .describe('average: the points.'),
          axis: z
            .enum(['horizontal', 'vertical', 'both'])
            .nullable()
            .describe('average: one height, one place across, or one point.'),
        })
        .describe('The path.'),
      run: async (
        { photoId, stepId, action, subpath, point, with: other, points, axis },
        context,
      ) => {
        const { frame } = photoOf(deps, context, photoId).photo;
        if (action === 'average') {
          if (!points || points.length < 2) {
            throw new Error('average takes two or more points.');
          }
          return edit(
            context,
            photoId,
            (document) =>
              averagePoints(document, points, axis ?? 'both', frame),
            (_after, made) => ({ stepIds: made.result }),
            {
              unchanged:
                'Nothing changed: fewer than two of the points are there.',
            },
          );
        }
        const s = Math.floor(subpath ?? 0);
        const needPoint = () => {
          if (point === null) throw new Error(`${action} needs the point.`);
          return point;
        };
        const make = (document: PhotoDocument): Edit<string> | null => {
          const found = pathStepOf(document, stepId, action !== 'join');
          if (!found) {
            throw new Error(
              `${stepId} is not a path layer. get_photo shows the steps.`,
            );
          }
          if (action !== 'join') {
            const at = needPointIf(action, point);
            const change: PathPointEdit =
              action === 'add_point'
                ? {
                    action,
                    subpath: s,
                    segment: Math.floor(at),
                    t: at - Math.floor(at) || 0.5,
                  }
                : action === 'delete_point' ||
                    action === 'cut' ||
                    action === 'smooth' ||
                    action === 'corner'
                  ? { action, subpath: s, point: Math.floor(at) }
                  : action === 'reverse'
                    ? { action, subpath: subpath === null ? null : s }
                    : { action, subpath: s };
            return editPathPoints(document, stepId, change);
          }
          const otherPath = other && pathStepOf(document, other.stepId);
          const end = endOf(found.path[s]?.points.length, needPoint());
          const otherEnd =
            other &&
            endOf(
              otherPath?.path[Math.floor(other.subpath)]?.points.length,
              other.point,
            );
          if (!end || !other || !otherEnd) {
            throw new Error(
              'join takes two open ends: point 0 or the last point of each subpath.',
            );
          }
          return joinPaths(
            document,
            { stepId, subpath: s, end },
            {
              stepId: other.stepId,
              subpath: Math.floor(other.subpath),
              end: otherEnd,
            },
            frame,
          );
        };
        return edit(context, photoId, make, () => ({ stepId }), {
          unchanged:
            'Nothing changed: there is no such point, or nothing would be left.',
        });
      },
    }),
    tool({
      name: 'recolor',
      title: 'Recolor artwork',
      description:
        'Illustrator’s Recolor Artwork: the colors (fills, strokes, text, gradient colors) of layers (ids; null for all) mapped from one to another within a tolerance, or every hue turned and saturation and lightness shifted. Returns the stepIds changed.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          ids: z
            .array(z.string().min(1))
            .nullable()
            .describe('stepIds or groupIds; null for every layer.'),
          map: z
            .array(
              z.object({
                from: z
                  .string()
                  .regex(/^#[0-9a-fA-F]{6}$/)
                  .describe('#rrggbb.'),
                to: z
                  .string()
                  .regex(/^#[0-9a-fA-F]{6}$/)
                  .describe('#rrggbb.'),
              }),
            )
            .nullable()
            .describe('Colors into others; null for none.'),
          tolerance: z
            .number()
            .min(0)
            .max(442)
            .nullable()
            .describe(
              'How far a color may be from `from` (RGB distance); null for exact.',
            ),
          hue: z
            .number()
            .min(-180)
            .max(180)
            .nullable()
            .describe('Degrees to turn every hue.'),
          saturation: z
            .number()
            .min(-100)
            .max(100)
            .nullable()
            .describe('Grayer − to vivid +.'),
          lightness: z
            .number()
            .min(-100)
            .max(100)
            .nullable()
            .describe('Darker − to lighter +.'),
        })
        .describe('Which layers, and how their colors change.'),
      run: async (
        { photoId, ids, map, tolerance, hue, saturation, lightness },
        context,
      ) =>
        edit(
          context,
          photoId,
          (document) =>
            recolorSteps(document, ids ?? [], {
              map: map ?? [],
              tolerance: tolerance ?? 0,
              hue: hue ?? 0,
              saturation: saturation ?? 0,
              lightness: lightness ?? 0,
            }),
          (_after, made) => ({ stepIds: made.result }),
          {
            unchanged: 'No color changed: none matched, or nothing was asked.',
          },
        ),
    }),
    tool({
      name: 'blend',
      title: 'Blend two shapes',
      description:
        'Illustrator’s Blend: count steps between two shapes, paths or texts (boxes, colors, strokes, outlines eased), just above `from` on its layer. Different shapes blend as paths when their points line up. With `live`, a live blend: its steps made again whenever an end (or its spine) changes; then change, release, expand or reverse one by any of its stepIds as `from`; `pace` eases it (slow start, slow end), places, shapes and colors alike or apart. Returns the stepIds of its steps.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          from: z
            .string()
            .min(1)
            .describe(
              'stepId to start from; for a live blend’s action, any of its steps.',
            ),
          to: z.string().min(1).nullable().describe('stepId to end at.'),
          count: z
            .number()
            .int()
            .min(1)
            .max(MAX_BLEND_STEPS)
            .nullable()
            .describe('Steps between them (spacing steps).'),
          live: z
            .object({
              action: z
                .enum(['make', 'change', 'release', 'expand', 'reverse'])
                .optional()
                .describe('make (the default): a new live blend from, to.'),
              spacing: z
                .enum(['smooth', 'steps', 'distance'])
                .optional()
                .describe(
                  'smooth: as many as the colors need; steps: count; distance: one every `every`.',
                ),
              every: z
                .number()
                .min(0.1)
                .max(100)
                .optional()
                .describe('distance: % of the shorter side.'),
              spine: z
                .string()
                .min(1)
                .nullable()
                .optional()
                .describe(
                  'A path layer’s stepId the steps lie along (Replace Spine, hidden); null: straight.',
                ),
              orient: z
                .enum(['page', 'path'])
                .optional()
                .describe('Along the spine, turned with it (path) or not.'),
              pace: z
                .object({
                  all: Gathers.optional().describe('All three alike.'),
                  place: Gathers.optional().describe('Where the steps are.'),
                  shape: Gathers.optional().describe('Their size and shape.'),
                  color: Gathers.optional().describe('Their colors.'),
                })
                .optional()
                .describe(
                  'Easing: how steps gather at each end, all alike or each part by itself; those left out stay.',
                ),
              gaps: z
                .boolean()
                .optional()
                .describe(
                  'Even gaps between things of other sizes, not even middles.',
                ),
            })
            .nullish()
            .describe('A live blend, and what to do with it.'),
        })
        .describe('What to blend.'),
      run: async ({ photoId, from, to, count, live }, context) => {
        const { frame } = photoOf(deps, context, photoId).photo;
        const spacing = (): BlendSpacing | undefined =>
          live?.spacing === 'smooth'
            ? { kind: 'smooth' }
            : live?.spacing === 'distance'
              ? { kind: 'distance', every: live.every ?? 5 }
              : live?.spacing === 'steps' || count
                ? { kind: 'steps', count: count ?? 3 }
                : undefined;
        const action = live?.action ?? 'make';
        const { all, ...parts } = live?.pace ?? {};
        const pace = {
          ...(all ? { place: all, shape: all, color: all } : {}),
          ...parts,
        };
        return edit(
          context,
          photoId,
          (document) => {
            if (live && action !== 'make') {
              if (!liveBlendOf(document, from)) {
                throw new Error(`${from} is in no live blend.`);
              }
              if (action === 'release' || action === 'expand') {
                return endLiveBlend(document, from, action);
              }
              const given = spacing();
              return changeLiveBlend(
                document,
                from,
                {
                  ...(given ? { spacing: given } : {}),
                  ...(live.spine !== undefined ? { spine: live.spine } : {}),
                  ...(live.orient ? { orient: live.orient } : {}),
                  ...(action === 'reverse' ? { reverse: true } : {}),
                  pace,
                  gaps: live.gaps,
                },
                frame,
              );
            }
            if (!to) throw new Error('Give `to`, the stepId to end at.');
            if (!live) {
              return blendSteps(document, {
                from,
                to,
                count: count ?? 3,
                frame,
              });
            }
            return makeLiveBlend(document, {
              from,
              to,
              spacing: spacing() ?? { kind: 'smooth' },
              ...(live.spine ? { spine: live.spine } : {}),
              ...(live.orient ? { orient: live.orient } : {}),
              pace,
              gaps: live.gaps,
              frame,
            });
          },
          (_after, made) => ({ stepIds: made.result as string[] }),
          {
            unchanged:
              'They can’t blend: give two shapes, paths or texts (get_photo ids); letters blend only with letters, and pictures and adjustments don’t. A spine must be a path layer.',
          },
        );
      },
    }),
    tool({
      name: 'shape_builder',
      title: 'Shape Builder',
      description:
        'Illustrator’s Shape Builder on two or more filled shapes and paths: each `merge` stroke joins the regions it passes through (where they overlap and where they don’t) into one, painted as the first it touches; regions an `erase` point is in go. Shapes not touched stay the live shapes they are. With a `knife` line (Illustrator’s Knife) it cuts each of `ids` along it instead. With an `intertwine` line round a part of `ids[0]` (any layer, a whole one too), that part shows in front of everything, a live copy (weaving two rings: round one of their crossings). Returns the shapes’ stepIds.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          ids: z
            .array(
              z
                .string()
                .min(1)
                .describe('A stepId or groupId, from get_photo.'),
            )
            .min(1)
            .describe('The shapes and paths.'),
          merge: z
            .array(FlatPoints.min(2))
            .nullable()
            .describe('Strokes, each x, y, x, y… in 0–1 of the picture.'),
          erase: FlatPoints.nullable().describe(
            'Points x, y, x, y… in 0–1: the regions they are in go.',
          ),
          knife: FlatPoints.min(4)
            .nullable()
            .describe('A line x, y, x, y… in 0–1 to cut along.'),
          intertwine: FlatPoints.min(6)
            .nullable()
            .describe('A line x, y, x, y… in 0–1 round the part.'),
        })
        .describe('The shapes, and what to merge and take away.'),
      run: async (
        { photoId, ids, merge, erase, knife, intertwine },
        context,
      ) => {
        const { photo } = photoOf(deps, context, photoId);
        if (intertwine) {
          return edit(
            context,
            photo.id,
            (now) => partInFront(now, ids[0], pointsOf(intertwine)),
            (_after, made) => ({ stepId: made.result }),
            {
              unchanged:
                'There is no such layer, or it is locked: give its stepId or groupId (get_photo) first in ids.',
            },
          );
        }
        if (knife) {
          const cut = preparedOr(
            await knifeFlow(
              photo.document,
              ids,
              pointsOf(knife),
              deps.ports(context, photo.id),
            ),
            () =>
              'The line cuts none of them through: give filled shapes or paths that are shown and not locked, and a line across them.',
          );
          return edit(context, photo.id, cut.make, (_after, made) => ({
            stepIds: made.result,
          }));
        }
        const flow = await shapeBuilderFlow(
          photo.document,
          ids,
          {
            merge: (merge ?? []).map(pointsOf),
            erase: pointsOf(erase ?? []),
          },
          deps.ports(context, photo.id),
        );
        if (isFlowProblem(flow) && flow.problem === 'empty') {
          return jsonResult({
            changed: false,
            photoId: photo.id,
            note: 'Nothing would be left, so nothing changed.',
          });
        }
        const ready = preparedOr(
          flow,
          (problem) =>
            `Shape Builder takes two or more filled shapes or paths that are shown and not locked; ${problem.problem === 'too-few' ? problem.count : 0} of these are.`,
        );
        return edit(context, photo.id, ready.make, (_after, made) => ({
          stepIds: made.result,
        }));
      },
    }),
  ];
}
