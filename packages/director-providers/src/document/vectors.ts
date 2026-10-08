// Vectors as tools: a path's points, and SVG drawings brought in as layers
// (through open_image). Text into shapes is `layer`'s to_path (write.ts).
// Edits go to the window as every other edit does; opening an SVG as a new
// photo is done at once.

import {
  EDIT_META,
  type JsonObject,
  jsonResult,
  type Tool,
  type ToolContext,
  tool,
} from '@photo/director';
import { type PathEnd, readSvg } from '@photo/engine';
import {
  diffDocuments,
  type Edit,
  editPathPoints,
  importSvgLayers,
  joinPaths,
  type PathPointEdit,
  type PhotoDocument,
  pathStepOf,
  sameSteps,
  settle,
} from '@photo/engine-director';
import { z } from 'zod';

import type { DocumentDeps } from './deps';
import { describeDiff } from './describe';
import { PhotoId, photoOf } from './target';

/** Which end of an open subpath `point` is: its first or its last. */
function endOf(count: number | undefined, point: number): PathEnd | null {
  if (!count) return null;
  if (point === 0) return 'start';
  return point === count - 1 ? 'end' : null;
}

/** The point an action needs; 0 for the ones that need none. */
function needPointIf(action: string, point: number | null): number {
  if (['add_point', 'delete_point', 'cut'].includes(action)) {
    if (point === null) throw new Error(`${action} needs the point.`);
    return point;
  }
  return 0;
}

/** Hands an edit to the window and says what changed; null when nothing would. */
async function take<R>(
  deps: DocumentDeps,
  context: ToolContext,
  photoId: string,
  document: PhotoDocument,
  made: Edit<R> | null,
  more: JsonObject = {},
) {
  const after = made ? settle(document, made) : null;
  if (!made || !after || sameSteps(after, document)) return null;
  const taken = await deps.apply(context, photoId, made);
  return jsonResult(
    {
      changed: true,
      photoId,
      did: made.label,
      proposed: taken === 'proposed',
      ...more,
      ...describeDiff(after, diffDocuments(document, after)),
    },
    { _meta: { [EDIT_META]: { photoId, label: made.label } } },
  );
}

/**
 * SVG markup brought in as layers, as opening an .svg does (open_image):
 * a new photo, made at once, or onto `photoId` as an edit.
 */
export async function bringSvg(
  deps: DocumentDeps,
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
    });
  }
  const { photo } = photoOf(deps, context, svg.photoId);
  const hrefs = drawing.groups.flatMap((group) =>
    group.items.flatMap((item) => (item.type === 'image' ? [item.href] : [])),
  );
  const assets = hrefs.length ? await deps.svgAssets(context, hrefs) : {};
  const made = importSvgLayers(photo.document, drawing, {
    frame: photo.frame,
    name: svg.name.replace(/\.svg$/i, '').trim() || 'Drawing',
    assets,
  });
  const taken = await take(deps, context, photo.id, photo.document, made, {
    layerIds: made?.result.layerIds ?? [],
    skipped: drawing.skipped,
  });
  if (taken) return taken;
  throw new Error(
    `Nothing in it could come in${drawing.skipped.length ? `: ${drawing.skipped.join(', ')}` : ''}.`,
  );
}

export function vectorTools(deps: DocumentDeps): Tool[] {
  return [
    tool({
      name: 'edit_path',
      title: 'Edit path points',
      description:
        'A path layer’s points (get_photo with its stepId lists them): add_point, delete_point, cut there, join an open end to `with`’s, reverse, close, open.',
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
        })
        .describe('The path.'),
      run: async (
        { photoId, stepId, action, subpath, point, with: other },
        context,
      ) => {
        const { photo } = photoOf(deps, context, photoId);
        const { document, frame } = photo;
        const found = pathStepOf(document, stepId);
        if (!found) {
          throw new Error(
            `${stepId} is not a path layer. get_photo shows the steps.`,
          );
        }
        const s = Math.floor(subpath ?? 0);
        const needPoint = () => {
          if (point === null) throw new Error(`${action} needs the point.`);
          return point;
        };
        let made: Edit<string> | null;
        if (action === 'join') {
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
          made = joinPaths(
            document,
            { stepId, subpath: s, end },
            {
              stepId: other.stepId,
              subpath: Math.floor(other.subpath),
              end: otherEnd,
            },
            frame,
          );
        } else {
          const at = needPointIf(action, point);
          const edit: PathPointEdit =
            action === 'add_point'
              ? {
                  action,
                  subpath: s,
                  segment: Math.floor(at),
                  t: at - Math.floor(at) || 0.5,
                }
              : action === 'delete_point' || action === 'cut'
                ? { action, subpath: s, point: Math.floor(at) }
                : action === 'reverse'
                  ? { action, subpath: subpath === null ? null : s }
                  : { action, subpath: s };
          made = editPathPoints(document, stepId, edit);
        }
        return (
          (await take(deps, context, photo.id, document, made, { stepId })) ??
          jsonResult({
            changed: false,
            photoId: photo.id,
            note: 'Nothing changed: there is no such point, or nothing would be left.',
          })
        );
      },
    }),
  ];
}
