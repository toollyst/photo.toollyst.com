// The Count tool and Straighten as tools: numbered marks kept over the
// picture (get_photo's layout lists them), and the photo turned: along a
// line, by what shows in it, or a quarter. The Ruler's readings are check's `measure`. Edits go to the window
// as every other edit does.

import {
  type JsonObject,
  jsonResult,
  type Tool,
  tool,
} from '@photo/director-mcp';
import {
  addCountGroup,
  addCounts,
  addRecords,
  addSamples,
  addScaleBar,
  areaValues,
  changeCountGroup,
  clearCounts,
  countsMeasured,
  type Edit,
  foundBy,
  levelBy,
  lineValues,
  type Measured,
  type PhotoDocument,
  partValues,
  recordsCsv,
  removeCount,
  removeRecords,
  removeSamples,
  renameRecord,
  samplesOf,
  setEdges,
  setMeasureScale,
  setPerspective,
  setSampleSize,
  straightenAlong,
  turnOf,
  turnPhoto,
} from '@photo/doc';
import { lineMeasure } from '@photo/engine';
import { z } from 'zod';

import type { AreaMeasuring, Editing, StraightLines } from './deps';
import { editHelpers } from './hand-over';
import { edgesTold, TOLD, whyNot } from './straight';
import { PhotoId, photoOf } from './target';

const Point = z.object({ x: z.number(), y: z.number() });
const shareOf = (at: number, of: number) => Math.round((at / of) * 1e4) / 1e4;

/** What each of these asks to be found for the photo's own Lens correction. */
const STANDS = { auto: 'auto', upright: 'vertical', full: 'full' } as const;

export function measureTools(
  deps: Editing & StraightLines & AreaMeasuring,
): Tool[] {
  const { edit } = editHelpers(deps);
  const measured = async (
    ...[context, photoId, least]: Parameters<AreaMeasuring['measureArea']>
  ) => {
    const made = await deps.measureArea(context, photoId, least);
    if (!made?.whole) {
      throw new Error('Nothing is selected (select_area first).');
    }
    return { whole: made.whole, parts: made.parts };
  };
  return [
    tool({
      name: 'count',
      title: 'Count',
      description:
        'The Count tool: numbered marks over the picture, never drawn in it. "add" `points` (canvas pixels) to `group` (id or name; the last, or a new one); "places" marks each separate place the selection is in, of `least` pixels or more (select_area by color: cells, seeds, people); "remove" number `number`; "clear" a group (or all); "group" makes one (`name`, `color`); "change" a group (`name`, `color`, `visible`, `marker`, `label` px) or `remove` it. Returns the numbers given.',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        action: z.enum(['add', 'places', 'remove', 'clear', 'group', 'change']),
        least: z.number().min(1).nullable().optional(),
        group: z.string().nullable(),
        points: z.array(Point).nullable(),
        number: z.number().int().min(1).nullable(),
        name: z.string().nullable(),
        color: z.string().nullable(),
        visible: z.boolean().nullable(),
        marker: z.number().nullable(),
        label: z.number().nullable(),
        remove: z.boolean().nullable(),
      }),
      run: async (input, context) => {
        const given = <T>(value: T | null) =>
          value === null ? undefined : value;
        const { photo } = photoOf(deps, context, input.photoId);
        const places =
          input.action === 'places'
            ? (await measured(context, photo.id, input.least ?? 10)).parts
            : [];
        return edit(
          context,
          input.photoId,
          (now): Edit<unknown> | null => {
            switch (input.action) {
              case 'add':
                if (!input.points?.length)
                  throw new Error('add takes `points`.');
                return addCounts(now, input.points, given(input.group));
              case 'places':
                return addCounts(
                  now,
                  places.map(({ center }) => center),
                  given(input.group),
                );
              case 'remove':
                if (!input.group || !input.number) {
                  throw new Error('remove takes `group` and `number`.');
                }
                return removeCount(now, input.group, input.number);
              case 'clear':
                return clearCounts(now, given(input.group));
              case 'group':
                return addCountGroup(now, {
                  name: given(input.name),
                  color: given(input.color),
                });
              case 'change':
                if (!input.group) throw new Error('change takes `group`.');
                return changeCountGroup(now, input.group, {
                  name: given(input.name),
                  color: given(input.color),
                  visible: given(input.visible),
                  marker: given(input.marker),
                  label: given(input.label),
                  remove: given(input.remove),
                });
            }
          },
          (_after, made): JsonObject =>
            typeof made.result === 'string'
              ? { group: made.result }
              : made.result && typeof made.result === 'object'
                ? (made.result as JsonObject)
                : {},
          { unchanged: 'Nothing changed: no such group or number.' },
        );
      },
    }),
    tool({
      name: 'color_samples',
      title: 'Color samples',
      description:
        'Color samplers: places pinned on the photo whose color the person sees while values change, never drawn in it. "add" `points` (0–1 of the picture); "remove" `ids` (null: all); "size": the square each is the mean of, `size` pixels (1–101); "list". Returns every sample: id and place (0–1). Their colors: sample with `points` null and `pinned`.',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        action: z.enum(['add', 'remove', 'size', 'list']),
        points: z.array(Point).nullish(),
        ids: z.array(z.string()).nullish(),
        size: z.number().int().min(1).max(101).nullish(),
      }),
      run: async ({ photoId, action, points, ids, size }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const { frame } = photo;
        const told = (document: Pick<PhotoDocument, 'layout'>): JsonObject => {
          const samples = samplesOf(document);
          return {
            size: samples.size,
            samples: samples.points.map(({ id, x, y }) => ({
              id,
              at: [shareOf(x, frame.width), shareOf(y, frame.height)],
            })),
          };
        };
        if (action === 'list') return jsonResult(told(photo.document));
        return edit(
          context,
          photo.id,
          (now): Edit<unknown> | null => {
            if (action === 'remove')
              return removeSamples(now, ids ?? undefined);
            if (action === 'size') {
              if (!size) throw new Error('size takes `size`.');
              return setSampleSize(now, size);
            }
            if (!points?.length) throw new Error('add takes `points`.');
            return addSamples(
              now,
              points.map(({ x, y }) => ({
                x: x * frame.width,
                y: y * frame.height,
              })),
            );
          },
          (after) => told(after),
          { unchanged: 'Nothing changed: no such sample.' },
        );
      },
    }),
    tool({
      name: 'measurements',
      title: 'Measurement record',
      description:
        'What is measured, kept with the photo as lines of a table (Photoshop’s Measurement Log). "line" `from`–`to` (0–1); "selection": its area, perimeter, circularity, bounds, grays; "parts": a line for each separate place selected, of `least` pixels or more; "counts": each count group; "rename" `ids[0]` to `name`; "remove" `ids` (null all); "scale": `scale.pixels` are `scale.length` `scale.unit` for real (null: the photo’s units), said so from then on; "bar": a scale bar on the photo, `length` in that unit long (null: a round one); "list". Returns the records, as CSV text with `csv`.',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        action: z.enum([
          'line',
          'selection',
          'parts',
          'counts',
          'rename',
          'remove',
          'scale',
          'bar',
          'list',
        ]),
        from: Point.nullable().optional(),
        to: Point.nullable().optional(),
        least: z.number().min(1).nullable().optional(),
        ids: z.array(z.string()).nullable().optional(),
        name: z.string().nullable().optional(),
        scale: z
          .object({
            pixels: z.number().positive(),
            length: z.number().positive(),
            unit: z.string(),
          })
          .nullable()
          .optional(),
        length: z.number().positive().nullable().optional(),
        csv: z.boolean().nullable().optional(),
      }),
      run: async (input, context) => {
        const { photo } = photoOf(deps, context, input.photoId);
        const { action, from, to, name } = input;
        const told = ({ layout }: PhotoDocument): JsonObject =>
          input.csv
            ? { csv: recordsCsv(layout?.records ?? []) }
            : {
                records: (layout?.records ?? []) as unknown as JsonObject[],
                ...(layout?.scale ? { scale: { ...layout.scale } } : {}),
              };
        if (action === 'list') return jsonResult(told(photo.document));
        const lines: Measured[] = [];
        if (action === 'line') {
          if (!from || !to) throw new Error('line takes `from` and `to`.');
          const { width, height } = photo.frame;
          const on = ({ x, y }: typeof from) => ({
            x: x * width,
            y: y * height,
          });
          lines.push({
            of: 'line',
            name: name ?? undefined,
            values: lineValues(lineMeasure(on(from), on(to))),
          });
        } else if (action === 'selection' || action === 'parts') {
          const { whole, parts } = await measured(
            context,
            photo.id,
            input.least ?? 10,
          );
          lines.push(
            ...(action === 'parts'
              ? parts.map((part) => ({
                  of: 'part' as const,
                  values: partValues(part),
                }))
              : [
                  {
                    of: 'area' as const,
                    name: name ?? undefined,
                    values: areaValues(whole),
                  },
                ]),
          );
        } else if (action === 'counts') {
          lines.push(...countsMeasured(photo.document));
        }
        return edit(
          context,
          photo.id,
          (now): Edit<unknown> | null => {
            switch (action) {
              case 'rename':
                if (!input.ids?.[0] || !name) {
                  throw new Error('rename takes `ids` and `name`.');
                }
                return renameRecord(now, input.ids[0], name);
              case 'remove':
                return removeRecords(now, input.ids ?? null);
              case 'scale':
                return setMeasureScale(now, input.scale ?? null);
              case 'bar':
                return addScaleBar(now, photo.frame, {
                  length: input.length ?? undefined,
                });
              default:
                return addRecords(now, lines);
            }
          },
          told,
          { unchanged: 'Nothing changed: nothing there to keep or to change.' },
        );
      },
    }),
    tool({
      name: 'straighten',
      title: 'Straighten',
      description:
        'Makes the photo level, stands its walls up, or turns it, as it is seen. Along a line: `from`–`to` (0–1 of the picture as it shows) made level, or upright when nearer upright (Straighten Layer: Rotate and flip’s Straighten, up to 45°). Or `by`: "level" finds how far the photo leans by its own horizon and edges and turns it back; "auto", "upright" and "full" straighten its perspective by what is built in it, as its own Lens correction’s `rotate`, `vertical`, `horizontal`, sliders to change after: "upright" stands its walls up, "full" also lays level the wall it faces, "auto" as much of that as leaves 70% of the photo; "faces" takes back how a wide lens stretches what is near the edges, as far as the faces there need (the correction’s `projection`; `projectionKeeps` "faces" for those in corners); "left" and "right" a quarter turn; "flip-horizontal" and "flip-vertical" a mirror. Where the photo doesn’t say, nothing changes and the note tells why and what to give. Returns the turn in degrees.',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        from: Point.nullable().optional(),
        to: Point.nullable().optional(),
        by: z
          .enum([
            'level',
            'auto',
            'upright',
            'full',
            'faces',
            'left',
            'right',
            'flip-horizontal',
            'flip-vertical',
          ])
          .nullable()
          .optional(),
      }),
      run: async ({ photoId, from, to, by }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        if (!by === !(from && to)) {
          throw new Error('Say a line (`from` and `to`), or `by`.');
        }
        const turned = (after: PhotoDocument): JsonObject => ({
          turned: Math.round((turnOf(after).angle - was.angle) * 100) / 100,
        });
        const was = turnOf(photo.document);
        if (from && to) {
          return edit(
            context,
            photo.id,
            (now, others) =>
              straightenAlong(now, from, to, photo.frame, others),
            turned,
            { unchanged: 'Nothing changed: the line is level already.' },
          );
        }
        if (by === 'level') {
          const said = await deps.level(context, photo.id);
          return edit(
            context,
            photo.id,
            (now, others) =>
              'found' in said ? levelBy(now, said.found, others) : null,
            turned,
            {
              unchanged:
                'found' in said
                  ? 'Nothing changed: the photo is level already.'
                  : `Nothing changed: ${whyNot(said.problem, 'level')}`,
            },
          );
        }
        if (by === 'auto' || by === 'upright' || by === 'full') {
          const said = await deps.perspective(context, photo.id, STANDS[by]);
          const found = 'found' in said ? said.found : null;
          const why =
            'found' in said
              ? said.found.said && TOLD[said.found.said]
              : whyNot(said.problem, STANDS[by]);
          return edit(
            context,
            photo.id,
            (now, others) =>
              found?.changes
                ? foundBy(setPerspective(now, found.perspective, others), {
                    find: 'perspective',
                    by: STANDS[by],
                  })
                : null,
            (): JsonObject => (why ? { note: why } : {}),
            { unchanged: `Nothing changed: ${why}` },
          );
        }
        if (by === 'faces') {
          const found = await deps.edges(context, photo.id);
          const why = found ? edgesTold(found) : 'the photo was closed.';
          return edit(
            context,
            photo.id,
            (now, others) =>
              found && found.projection !== null
                ? setEdges(now, found.projection, others)
                : null,
            (): JsonObject => ({
              projection: found?.projection ?? 0,
              ...(why ? { note: why } : {}),
            }),
            { unchanged: `Nothing changed: ${why || 'it is so already.'}` },
          );
        }
        return edit(context, photo.id, (now, others) =>
          by ? turnPhoto(now, by, others) : null,
        );
      },
    }),
  ];
}
