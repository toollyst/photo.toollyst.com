// Photoshop's frame animation as a tool: frames that each show for a delay
// and hide, show, move or fade layers, tweened between, saved by export as
// an animated GIF or PNG. Every change is an edit of the document (one
// undo, proposed or applied as every other).

import {
  type JsonObject,
  jsonResult,
  type Tool,
  tool,
} from '@photo/director-mcp';
import {
  addFrame,
  animationOf,
  moveFrame,
  type PhotoDocument,
  removeFrame,
  setAnimation,
  setFrame,
  tweenFrames,
} from '@photo/doc';
import { MAX_DELAY, MAX_FRAMES, MIN_DELAY } from '@photo/engine';
import { z } from 'zod';

import type { Editing } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId, photoOf } from './target';

const Change = z.object({
  id: z.string().min(1).describe('A step id or layer id.'),
  hidden: z.boolean().nullable().describe('Hidden or shown in this frame.'),
  dx: z
    .number()
    .min(-4)
    .max(4)
    .nullable()
    .describe('Moved across, 0–1 of the picture.'),
  dy: z
    .number()
    .min(-4)
    .max(4)
    .nullable()
    .describe('Moved down, 0–1 of the picture.'),
  opacity: z.number().min(0).max(100).nullable().describe('Its opacity here.'),
});

/** The frames as an agent reads them. */
const framesOut = (photo: PhotoDocument): JsonObject => {
  const found = animationOf(photo);
  if (!found) return { frames: [] };
  const { frames, loop, format, dither } = found.animation;
  return {
    frames: frames.map((frame, index) => ({
      index,
      delay: frame.delay,
      changes: frame.changes.map((change) => ({ ...change })),
    })),
    loop,
    format,
    dither,
  } as JsonObject;
};

export function animationTools(deps: Editing): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'animation',
      title: 'Frame animation',
      description:
        'Photoshop’s frame animation: frames that each show for a delay (ms) and differ from the document by layers hidden, shown, moved (0–1 of the picture) or faded. "list"; "add" a copy of the frame before `index` (the first add starts with the document as frame 0); "remove", "move" (`index` to `to`); "set" a frame’s delay and changes (null leaves a field as it is; `clear` ids take a layer’s changes away); "tween" `count` frames between `index` and `to`; "settings": loop (0 forever), format, dither. export saves it. Returns the frames.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          action: z
            .enum(['list', 'add', 'remove', 'move', 'set', 'tween', 'settings'])
            .describe('What to do.'),
          index: z
            .number()
            .int()
            .min(0)
            .max(MAX_FRAMES)
            .nullable()
            .describe(
              'add: where (the end when null); remove, move, set, tween: which frame.',
            ),
          to: z
            .number()
            .int()
            .min(0)
            .max(MAX_FRAMES)
            .nullable()
            .describe('move: its new place; tween: the other frame.'),
          count: z
            .number()
            .int()
            .min(1)
            .max(MAX_FRAMES)
            .nullable()
            .describe('tween: frames to make between.'),
          frame: z
            .object({
              delay: z
                .number()
                .min(MIN_DELAY)
                .max(MAX_DELAY)
                .nullable()
                .describe('How long it shows, in ms.'),
              changes: z
                .array(Change)
                .nullable()
                .describe('set: how layers differ in it.'),
              clear: z
                .array(z.string().min(1))
                .nullable()
                .describe('set: layers back to the document in it.'),
            })
            .nullable()
            .describe('add, set: the frame.'),
          settings: z
            .object({
              loop: z
                .number()
                .int()
                .min(0)
                .max(100)
                .nullable()
                .describe('Times it plays, 0 forever.'),
              format: z
                .enum(['gif', 'apng'])
                .nullable()
                .describe('How export saves it.'),
              dither: z
                .boolean()
                .nullable()
                .describe('A GIF’s colors mixed in a fine pattern.'),
            })
            .nullable()
            .describe('settings: how it plays and saves.'),
        })
        .describe('Which photo, and what to do.'),
      run: async (input, context) => {
        const { photo } = photoOf(deps, context, input.photoId);
        const { action, index, to } = input;
        const delay = input.frame?.delay ?? null;
        const settings = input.settings;
        const after = (now: PhotoDocument) => framesOut(now);
        if (action === 'list') {
          return jsonResult({
            photoId: photo.id,
            ...framesOut(photo.document),
          });
        }
        const need = (value: number | null, what: string) => {
          if (value === null) throw new Error(`${action} takes ${what}.`);
          return value;
        };
        if (action === 'add') {
          return edit(
            context,
            photo.id,
            (now) =>
              addFrame(now, {
                ...(index !== null ? { at: index } : {}),
                ...(delay !== null ? { delay } : {}),
              }),
            after,
            { unchanged: `A photo holds at most ${MAX_FRAMES} frames.` },
          );
        }
        if (action === 'remove') {
          const at = need(index, 'an index');
          return edit(context, photo.id, (now) => removeFrame(now, at), after, {
            unchanged: `There is no frame ${at}. "list" lists them.`,
          });
        }
        if (action === 'move') {
          const from = need(index, 'an index');
          const place = need(to, '`to`');
          return edit(
            context,
            photo.id,
            (now) => moveFrame(now, from, place),
            after,
          );
        }
        if (action === 'tween') {
          const from = need(index, 'an index');
          const other = need(to, '`to`');
          const count = need(input.count, 'a count');
          return edit(
            context,
            photo.id,
            (now) => tweenFrames(now, from, other, count),
            after,
            { unchanged: 'Nothing to tween: two frames, apart, with room.' },
          );
        }
        if (action === 'settings') {
          return edit(
            context,
            photo.id,
            (now) =>
              animationOf(now)
                ? setAnimation(now, {
                    ...(settings?.loop != null ? { loop: settings.loop } : {}),
                    ...(settings?.format ? { format: settings.format } : {}),
                    ...(settings?.dither != null
                      ? { dither: settings.dither }
                      : {}),
                  })
                : null,
            after,
            { unchanged: 'No change, or no frames yet ("add" starts them).' },
          );
        }
        const at = need(index, 'an index');
        // Null leaves a field as it is; `clear` takes a layer's changes away.
        const changes = [
          ...(input.frame?.changes ?? []).map((change) =>
            Object.fromEntries(
              Object.entries(change).filter(([, value]) => value !== null),
            ),
          ),
          ...(input.frame?.clear ?? []).map((id) => ({ id })),
        ] as Parameters<typeof setFrame>[2]['changes'];
        return edit(
          context,
          photo.id,
          (now) =>
            setFrame(now, at, {
              ...(delay !== null ? { delay } : {}),
              changes,
            }),
          after,
          { unchanged: `No change, or no frame ${at}. "list" lists them.` },
        );
      },
    }),
  ];
}
