// Photoshop's video timeline as a tool: each layer a clip (start, end,
// fades) with keyframes, the view's pan and zoom, motion presets, and how
// the video is saved. Every change is an edit of the document (one undo,
// proposed or applied as every other).

import {
  type JsonObject,
  jsonResult,
  type Tool,
  tool,
} from '@photo/director-mcp';
import {
  addMotion,
  addTransition,
  animateLayers,
  chained,
  clipOf,
  closeGaps,
  detachSound,
  ENTRIES,
  MOTIONS,
  mediaClips,
  type PhotoDocument,
  STAYS,
  setClipSpeed,
  setKey,
  setTimeline,
  setTrack,
  splitClips,
  TRANSITIONS,
  type TrackChange,
  timelineOf,
  trimClip,
} from '@photo/doc';
import { MAX_DURATION, TRACK_CHANNELS, VIEW_TRACK } from '@photo/engine';
import { z } from 'zod';

import { TrackKeysInput } from '../schema';
import type { Editing } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId, photoOf } from './target';

const Seconds = z.number().min(0).max(MAX_DURATION);
const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** The timeline as an agent reads it. */
const timelineOut = (photo: PhotoDocument): JsonObject => {
  const found = timelineOf(photo);
  if (!found) return { tracks: [] };
  const clips = mediaClips(photo);
  return {
    ...found.timeline,
    ...(clips.length ? { clips } : {}),
  } as JsonObject;
};

/** A change with its nulls as `setTrack` takes them (null takes a field away). */
function trackChange(
  given: TrackChange,
  keys: z.infer<typeof TrackKeysInput> | null | undefined,
): TrackChange {
  const change: TrackChange = { ...given };
  if (keys) {
    // Null leaves a channel as it is; [] takes its keys away.
    change.keys = Object.fromEntries(
      Object.entries(keys)
        .filter(([, list]) => list != null)
        .map(([channel, list]) => [
          channel,
          list?.length
            ? list.map(({ ease, ...key }) => (ease ? { ...key, ease } : key))
            : null,
        ]),
    );
  }
  return change;
}

export function timelineTools(deps: Editing): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'timeline',
      title: 'Timeline',
      description: `Photoshop’s video timeline. A track per layer (step or layer id; "${VIEW_TRACK}" is the whole picture): when its clip starts and ends, fades (s), keyframes. "get"; "track" sets one (null fields as they are; \`clear\` takes them away; \`remove\` the track); "key" one keyframe (value null takes it away); "motion" a preset over the clip; "moves" ready-made ways in, while there and out, for several layers one after another; "speed" a video or sound clip’s (amount %); "trim" pulls a clip’s ends to track.start or track.end, what it plays staying in place; "split" cuts clips in two at amount seconds (id, or every video); "close_gaps"; "detach_sound" a video’s, by itself; "transition" at one end (a cross fade overlaps the clip next to it); "settings"; "remove" the timeline. export saves it (mp4, gif). Returns the timeline.`,
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          action: z
            .enum([
              'get',
              'track',
              'key',
              'motion',
              'moves',
              'speed',
              'trim',
              'split',
              'close_gaps',
              'detach_sound',
              'transition',
              'settings',
              'remove',
            ])
            .describe('What to do.'),
          id: z
            .string()
            .nullable()
            .describe(
              `track, key, motion: the layer, or "${VIEW_TRACK}"; speed, trim, split, detach_sound: the clip.`,
            ),
          track: z
            .object({
              start: Seconds.nullable().describe('When its clip starts.'),
              end: Seconds.nullable().describe('When it ends.'),
              fadeIn: Seconds.nullable().describe('Seconds it fades in.'),
              fadeOut: Seconds.nullable().describe('Seconds it fades out.'),
              fadeInColor: Hex.nullable().describe('Fades in from this color.'),
              fadeOutColor: Hex.nullable().describe('Fades out to this color.'),
              keys: TrackKeysInput.nullable().describe(
                'A channel given has these keys ([] none); null as it is.',
              ),
              clear: z
                .array(
                  z.enum([
                    'start',
                    'end',
                    'fadeIn',
                    'fadeOut',
                    'fadeInColor',
                    'fadeOutColor',
                  ]),
                )
                .nullable()
                .describe('Fields taken away.'),
              remove: z.boolean().nullable().describe('Takes the track away.'),
            })
            .nullable()
            .describe('track: its clip and keys.'),
          key: z
            .object({
              channel: z.enum(TRACK_CHANNELS),
              t: Seconds.describe('Seconds.'),
              value: z
                .number()
                .nullable()
                .describe(
                  'x, y 0–1 of the picture; scale %; rotation °; opacity 0–100.',
                ),
              ease: z
                .enum(['linear', 'smooth', 'hold'])
                .nullable()
                .describe('On to the next key.'),
            })
            .nullable()
            .describe('key: the keyframe.'),
          transition: z
            .object({
              kind: z.enum(TRANSITIONS),
              at: z.enum(['start', 'end']).describe('Which end of the clip.'),
              seconds: Seconds.describe('How long.'),
              color: Hex.nullable().describe('fade-color: the color.'),
            })
            .nullable()
            .describe('transition: which, where, how long.'),
          motion: z
            .enum(MOTIONS)
            .nullable()
            .describe('motion: from the clip’s start to its end.'),
          moves: z
            .object({
              ids: z.array(z.string()).min(1).describe('The layers, in turn.'),
              enter: z.enum(ENTRIES).nullable().describe('How they come in.'),
              stay: z.enum(STAYS).nullable().describe('While they are there.'),
              exit: z.enum(ENTRIES).nullable().describe('How they go.'),
              seconds: Seconds.nullable().describe('In and out take (0.6).'),
              apart: Seconds.nullable().describe(
                'Each starts so long after the one before (0).',
              ),
            })
            .nullable()
            .describe('moves: null parts stay as they are.'),
          amount: z
            .number()
            .min(0)
            .max(1000)
            .nullable()
            .describe(
              'motion: zoom %, pan % of the picture, turn °. speed: % (25–400). split: seconds.',
            ),
          settings: z
            .object({
              duration: z.number().min(0.1).max(MAX_DURATION).nullable(),
              fps: z.enum(['12', '15', '24', '25', '30', '60']).nullable(),
              fadeColor: z
                .string()
                .nullable()
                .describe('What the view fades from and to.'),
              height: z
                .enum(['document', '2160', '1080', '720', '480'])
                .nullable(),
              format: z.enum(['mp4', 'gif']).nullable(),
              quality: z.number().min(0).max(100).nullable(),
            })
            .nullable()
            .describe('settings: the video’s length (s) and how it saves.'),
        })
        .describe('Which photo, and what to do.'),
      run: async (input, context) => {
        const { photo } = photoOf(deps, context, input.photoId);
        const { action } = input;
        const after = (now: PhotoDocument) => timelineOut(now);
        if (action === 'get') {
          return jsonResult({
            photoId: photo.id,
            ...timelineOut(photo.document),
          });
        }
        if (action === 'remove') {
          return edit(
            context,
            photo.id,
            (now) => setTimeline(now, null),
            after,
            {
              unchanged: 'This photo has no timeline.',
            },
          );
        }
        if (action === 'settings') {
          const given = input.settings;
          if (!given) throw new Error('settings takes the settings.');
          return edit(
            context,
            photo.id,
            (now) =>
              setTimeline(now, {
                ...(given.duration != null ? { duration: given.duration } : {}),
                ...(given.fps ? { fps: Number(given.fps) } : {}),
                ...(given.fadeColor ? { fadeColor: given.fadeColor } : {}),
                ...(given.height
                  ? {
                      height:
                        given.height === 'document'
                          ? null
                          : Number(given.height),
                    }
                  : {}),
                ...(given.format ? { format: given.format } : {}),
                ...(given.quality != null ? { quality: given.quality } : {}),
              }),
            after,
          );
        }
        if (action === 'moves') {
          const { moves } = input;
          if (!moves) throw new Error('moves takes the moves.');
          const { ids, ...ways } = moves;
          return edit(
            context,
            photo.id,
            (now) =>
              animateLayers(now, ids, {
                enter: ways.enter ?? undefined,
                stay: ways.stay ?? undefined,
                exit: ways.exit ?? undefined,
                seconds: ways.seconds ?? undefined,
                apart: ways.apart ?? undefined,
              }),
            after,
            { unchanged: 'No change, or not layers of this photo.' },
          );
        }
        if (action === 'close_gaps') {
          return edit(context, photo.id, closeGaps, after, {
            unchanged: 'There are no gaps between the clips.',
          });
        }
        if (action === 'split') {
          const at = input.amount;
          if (at == null) throw new Error('split takes an amount (seconds).');
          return edit(
            context,
            photo.id,
            (now) =>
              splitClips(
                now,
                input.id
                  ? [clipOf(now, input.id)?.id ?? input.id]
                  : mediaClips(now).flatMap(({ id, kind }) =>
                      kind === 'video' ? [id] : [],
                    ),
                at,
              ),
            after,
            { unchanged: 'No clip is on then.' },
          );
        }
        const id = input.id;
        if (!id) throw new Error(`${action} takes an id.`);
        const unchanged = `No change, or "${id}" is not a layer of this photo.`;
        if (action === 'track') {
          const given = input.track;
          if (given?.remove) {
            return edit(
              context,
              photo.id,
              (now) => setTrack(now, id, null),
              after,
              {
                unchanged,
              },
            );
          }
          const fields: TrackChange = {};
          for (const field of ['start', 'end', 'fadeIn', 'fadeOut'] as const) {
            if (given?.[field] != null) fields[field] = given[field];
          }
          if (given?.fadeInColor) fields.fadeInColor = given.fadeInColor;
          if (given?.fadeOutColor) fields.fadeOutColor = given.fadeOutColor;
          for (const field of given?.clear ?? []) fields[field] = null;
          return edit(
            context,
            photo.id,
            (now) => setTrack(now, id, trackChange(fields, given?.keys)),
            after,
            { unchanged },
          );
        }
        if (action === 'key') {
          const key = input.key;
          if (!key) throw new Error('key takes the keyframe.');
          return edit(
            context,
            photo.id,
            (now) =>
              setKey(now, id, key.channel, {
                t: key.t,
                value: key.value,
                ...(key.ease ? { ease: key.ease } : {}),
              }),
            after,
            { unchanged },
          );
        }
        if (action === 'trim') {
          const { start, end } = input.track ?? {};
          const clip = clipOf(photo.document, id)?.id ?? id;
          return edit(
            context,
            photo.id,
            (now) =>
              chained(now, [
                (at) =>
                  start == null ? null : trimClip(at, clip, 'start', start),
                (at) => (end == null ? null : trimClip(at, clip, 'end', end)),
              ]),
            after,
            { unchanged: 'No change: it takes track.start or track.end.' },
          );
        }
        if (action === 'detach_sound') {
          return edit(context, photo.id, (now) => detachSound(now, id), after, {
            unchanged: `"${id}" is not a video that sounds.`,
          });
        }
        if (action === 'speed') {
          const speed = input.amount;
          if (speed == null) throw new Error('speed takes an amount (%).');
          return edit(
            context,
            photo.id,
            (now) => setClipSpeed(now, id, speed),
            after,
            { unchanged: `No change, or "${id}" is not a video or a sound.` },
          );
        }
        if (action === 'transition') {
          const transition = input.transition;
          if (!transition) throw new Error('transition takes the transition.');
          return edit(
            context,
            photo.id,
            (now) =>
              addTransition(now, id, {
                ...transition,
                color: transition.color ?? undefined,
              }),
            after,
            {
              unchanged:
                transition.kind === 'cross-fade'
                  ? `No clip next to "${id}" at its ${transition.at} to cross fade with.`
                  : unchanged,
            },
          );
        }
        const motion = input.motion;
        if (!motion) throw new Error('motion takes a motion.');
        return edit(
          context,
          photo.id,
          (now) => addMotion(now, id, motion, input.amount ?? undefined),
          after,
          { unchanged },
        );
      },
    }),
  ];
}
