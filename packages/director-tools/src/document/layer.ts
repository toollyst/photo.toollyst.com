// What a layer's menu does to one step or group besides hiding,
// removing and moving: lock, duplicate, ungroup, rename, text on a path, and the
// ones that need the window first (to_path, merge, rasterize, stamp: the
// flows of doc over the window's ports).

import {
  type JsonObject,
  jsonResult,
  type Tool,
  tool,
} from '@photo/director-mcp';
import {
  type Bake,
  BOARD_TOOL,
  bakeFlow,
  breakInstance,
  cssOf,
  duplicate,
  type Edit,
  effectLayersFlow,
  elementOf,
  fillFrame,
  fitLayerOf,
  fitToBackground,
  flattenFlow,
  frameOf,
  HOLDS,
  holdLayers,
  LAYER_MARKS,
  layerName,
  listedAs,
  makeFrame,
  markLayers,
  nameLayer,
  type PhotoDocument,
  pasteElement,
  pasteInAreaFlow,
  pasteOnPages,
  putTextInShape,
  putTextOnPath,
  replaceContents,
  resetTransform,
  setClippingPath,
  setOverprint,
  setPassThrough,
  setTextWrap,
  threadText,
  tidyLayers,
  tieLayers,
  toggleLock,
  toPathFlow,
  ungroup,
  unthreadText,
  untidy,
  untieLayers,
} from '@photo/doc';
import { pictureSize } from '@photo/engine';
import { z } from 'zod';

import type { Editing, PhotoOpening, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { find, PhotoId, photoOf } from './target';

/** Why text can't become a path, for the agent. */
const OUTLINE_PROBLEMS: Record<string, string> = {
  'not-outlinable':
    'Text that repeats across the photo, or in a mirrored or slanted box, can’t become shapes.',
  'device-font':
    'The device draws this font (sans, serif …) with a face it doesn’t share: set font to a Google font ("g:…") or an installed one (installed_fonts).',
  unavailable: 'The font’s files did not load; try again.',
  'missing-letter': 'The font lacks a letter of the text.',
  'too-long':
    'The text has more letters than one path holds: split it into shorter texts.',
};

/** A data: address's picture bytes, for its size; null for other text. */
function dataBytes(href: string): Uint8Array | null {
  const match = /^data:image\/[a-z+]+;base64,([\s\S]*)$/i.exec(href);
  if (!match) return null;
  try {
    return Uint8Array.from(atob(match[1].replace(/\s/g, '')), (letter) =>
      letter.charCodeAt(0),
    );
  } catch {
    return null;
  }
}

/** What a layer or a step is called in the list. */
function layerNameOf(photo: PhotoDocument, id: string): string {
  const listed = listedAs(photo, id);
  const step = photo.steps.find((each) => each.id === id);
  return (
    photo.groups[listed]?.name ?? (step ? layerName(photo, step) : 'Layer')
  );
}

export function layerTools(
  deps: Editing & WindowPorts & Pick<PhotoOpening, 'svgAssets'>,
): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'layer',
      title: 'A layer’s menu',
      description:
        'What a layer’s menu does to one step or group besides hiding, removing and moving: lock or unlock it (nothing of a locked one changes, whoever asks, until it is unlocked; `name` locks a part alone: place, content (what is drawn on it) or clear (paint goes only where something is drawn)), link: it goes with the layers in `with` whenever one of them is moved, scaled or turned, each still in its own place in the order; unlink, reset_transform: its turn, mirror, slant, perspective and warp off, duplicate it (the copy goes right above and is selected), copy_to: put it, as it is, on the open photo (photoId) in `with`, over what is selected there (Copy and Paste between photos, or on its own photo; pixel for pixel, smaller only if it wouldn’t fit), or where `name` says; css: its shapes, paths and texts as CSS (Copy CSS; nothing changes), ungroup a layer (keeps what is on it) or rename it (a step too); mark: the color (name) its row in the list is marked with, null for none. to_path: a shape, or Google-font text, into a path that draws the same (its points can then be edited). on_path: text (id) set along the path or shape in `with`, which it takes in (Type on a Path); its pathStart, pathEffect, pathFlip and baselineShift are then set_values. in_shape: text (id) wrapped inside the shape or closed path in `with`, which it takes in (Area Type). thread: text (id) runs on into the box of the layer in `with` (Threaded Text), which it takes in, a text’s words joining the story; unthread: back to one box (its frames are set_values `frames`). merge: into the layer under it, or with the ids in `with` into one Pixels layer (⌘E); rasterize: text, a shape or a layer into pixels; stamp: everything visible into a new layer on top (id: any). break: an instance (layer:instance) into a copy of what it draws, on a layer of its own (Break Link to Symbol). pass_through: the blend modes and adjustments on a layer reach what is under it (Photoshop’s Pass Through for a group); isolate: back to mixing on its own. frame: a shape, path or text (id) as a frame (Photoshop’s Frame tool, Convert to Frame) the open photo in `with` fills, clipped by it; on a frame, that photo goes in instead (frame ids: the layer moves both, the fill moves inside). replace: a smart object (a layer moved as one picture) or Pixels shows the picture in `with` (a data: address, base64 PNG, JPEG, WebP or GIF) instead, fitted to it, its transform, mask and style kept (Replace Contents). wrap: area text, over it or under, flows around it (a shape, path, picture or text; a layer: what is on it) (Illustrator’s Text Wrap; its textWrapOffset and textWrapInvert are set_values); unwrap: no more. flatten_effects, flatten_masks: what its effects, or its mask, draw made its own pixels, looking the same (Rasterize Layer Style, Apply Layer Mask); effects_to_layers: each effect on a layer of its own, all of them on one layer together (Layer Style › Create Layers); tidy: all of the photo’s layers, not this one (id: any): `name` empty or hidden takes those away, effects or masks flattens every one; those locked, used by another layer or shown by a layer comp stay and are told. fit_background: a layer with a picture on it made to belong in the photo: harmonize, match-grain and light-wrap put on it where it has none (each a step to set_values; add_layer with its layerId for layer:match-focus, as blurred as what is behind, and layer:cast-shadow). Returns what changed; a duplicate returns the copy’s id, to_path the path’s, a bake the Pixels step’s.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          id: z.string().min(1).describe('stepId or groupId, from get_photo.'),
          action: z
            .enum([
              'lock',
              'unlock',
              'link',
              'unlink',
              'reset_transform',
              'duplicate',
              'copy_to',
              'css',
              'ungroup',
              'rename',
              'mark',
              'to_path',
              'on_path',
              'in_shape',
              'thread',
              'unthread',
              'merge',
              'rasterize',
              'stamp',
              'break',
              'pass_through',
              'isolate',
              'overprint',
              'knock_out',
              'clip_file',
              'unclip_file',
              'wrap',
              'unwrap',
              'fit_background',
              'flatten_effects',
              'flatten_masks',
              'effects_to_layers',
              'tidy',
              'frame',
              'replace',
            ])
            .describe('What to do.'),
          with: z
            .array(z.string().min(1).describe('A stepId or groupId.'))
            .nullable()
            .describe(
              'For merge: the others to merge with; null merges down. For link: the layers it goes with. For on_path and in_shape: the path or shape; thread: the layer to run on into; copy_to, frame: the open photo (photoId) it goes to, or that fills it; replace: the picture.',
            ),
          name: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'For rename: the layer’s new name; for lock and unlock: place, content or clear, null for all of it; for mark: red, orange, yellow, green, blue, violet or gray; for copy_to: under (what is selected), inside or outside (the selection there, which masks it) or pages (every page, as far from its corner); for tidy: empty, hidden, effects or masks. Otherwise null.',
            ),
        })
        .describe('The step or group, and what to do to it.'),
      run: async ({ photoId, id, action, name, with: others }, context) => {
        if (
          action === 'merge' ||
          action === 'rasterize' ||
          action === 'stamp' ||
          action === 'to_path'
        ) {
          const { photo } = photoOf(deps, context, photoId);
          const ports = deps.ports(context, photo.id);
          const bake: Bake =
            action === 'stamp'
              ? { kind: 'stamp' }
              : action === 'rasterize'
                ? { kind: 'rasterize', id }
                : { kind: 'merge', ids: [id, ...(others ?? [])] };
          const ready = preparedOr(
            action === 'to_path'
              ? await toPathFlow(photo.document, id, ports)
              : await bakeFlow(photo.document, bake, ports),
            ({ problem }) => {
              if (action === 'to_path') {
                return problem === 'nothing'
                  ? `to_path works on a shape or text step; ${id} is not one.`
                  : (OUTLINE_PROBLEMS[problem] ?? OUTLINE_PROBLEMS.unavailable);
              }
              if (problem === 'empty') {
                return 'They draw nothing: there are no pixels to keep.';
              }
              return action === 'merge'
                ? 'Nothing to merge: give two or more layers, or one over a layer that draws (not an adjustment).'
                : 'Nothing to rasterize: give text, a shape, an image or a layer that draws.';
            },
          );
          return edit(
            context,
            photo.id,
            ready.make,
            (_after, made): JsonObject =>
              action === 'to_path'
                ? { pathId: made.result ?? null }
                : { stepId: made.result },
          );
        }
        if (
          action === 'in_shape' ||
          action === 'thread' ||
          action === 'unthread'
        ) {
          const { photo } = photoOf(deps, context, photoId);
          const [other] = others ?? [];
          if (action !== 'unthread' && !other) {
            throw new Error('Give the other layer in `with`.');
          }
          return edit(context, photo.id, (now) => {
            const made =
              action === 'in_shape'
                ? putTextInShape(now, id, other, photo.frame)
                : action === 'thread'
                  ? threadText(now, id, other)
                  : unthreadText(now, id);
            if (!made) {
              throw new Error(
                action === 'unthread'
                  ? `${id} is not threaded text.`
                  : `${action} takes text (${id}) and a layer it can use that is not locked (${other}).`,
              );
            }
            return made;
          });
        }
        if (action === 'tidy' && (name === 'empty' || name === 'hidden')) {
          const { photo } = photoOf(deps, context, photoId);
          const { kept } = untidy(photo.document, name);
          const stay: JsonObject = kept.length ? { kept } : {};
          return edit(
            context,
            photo.id,
            (now) => tidyLayers(now, name),
            (_after, made): JsonObject => ({ removed: made.result, ...stay }),
            { unchanged: `There is no ${name} layer to take away.` },
          );
        }
        if (
          action === 'tidy' ||
          action === 'flatten_effects' ||
          action === 'flatten_masks' ||
          action === 'effects_to_layers'
        ) {
          if (action === 'tidy' && name !== 'effects' && name !== 'masks') {
            throw new Error('Give empty, hidden, effects or masks in `name`.');
          }
          const { photo } = photoOf(deps, context, photoId);
          const ports = deps.ports(context, photo.id);
          const listed = listedAs(photo.document, id);
          const part =
            name === 'masks' || action === 'flatten_masks'
              ? 'masks'
              : 'effects';
          const ready = preparedOr(
            action === 'effects_to_layers'
              ? await effectLayersFlow(photo.document, listed, ports)
              : await flattenFlow(
                  photo.document,
                  part,
                  ports,
                  action === 'tidy' ? undefined : [listed],
                ),
            ({ problem }) =>
              problem === 'empty'
                ? 'They draw nothing: there are no pixels to keep.'
                : `No layer that shows and is unlocked has ${part} there.`,
          );
          return edit(
            context,
            photo.id,
            ready.make,
            (_after, made): JsonObject => ({ layerIds: made.result }),
          );
        }
        if (action === 'css') {
          const { photo } = photoOf(deps, context, photoId);
          const css = cssOf(photo.document, [id], photo.frame);
          if (!css) {
            throw new Error(
              `CSS draws shapes, paths and text; ${id} has none of them.`,
            );
          }
          return jsonResult({ css });
        }
        if (action === 'copy_to') {
          const { photo } = photoOf(deps, context, photoId);
          const [to] = others ?? [];
          if (!to) throw new Error('Give the photo to copy it to in `with`.');
          const here = to === photo.id;
          const element = elementOf(
            photo.document,
            [id],
            layerNameOf(photo.document, id),
            photo.frame,
            { asIs: here },
          );
          if ('problem' in element) {
            throw new Error(
              element.problem === 'nothing'
                ? `There is nothing on ${id} to copy.`
                : 'It draws from another photo or layer: rasterize it first, or copy that one too on a layer with it.',
            );
          }
          const { photo: there } = photoOf(deps, context, to);
          const { frame } = there;
          const whole =
            !!photo.document.groups[listedAs(photo.document, id)]?.board;
          const copied = (
            _after: unknown,
            made: { result: string[] },
          ): JsonObject => ({
            copyId: made.result[0] ?? null,
            ...(made.result.length > 1 ? { copyIds: made.result } : {}),
          });
          if (name === 'inside' || name === 'outside') {
            const ready = preparedOr(
              await pasteInAreaFlow(
                there.document,
                element,
                deps.ports(context, to),
                {
                  whole,
                  outside: name === 'outside',
                  name:
                    name === 'outside'
                      ? 'Round the selection'
                      : 'In the selection',
                },
              ),
              () => 'Nothing is selected there: select_area first.',
            );
            return edit(context, to, ready.make, copied);
          }
          return edit(
            context,
            to,
            (now) => {
              if (name !== 'pages') {
                return pasteElement(now, element, frame, {
                  whole,
                  under: name === 'under',
                });
              }
              const made = pasteOnPages(now, element, frame, {
                whole,
                still: here,
              });
              if (!made) {
                throw new Error('That photo has no other pages to put it on.');
              }
              return made;
            },
            copied,
          );
        }
        if (action === 'frame') {
          const [picture] = others ?? [];
          return edit(
            context,
            photoId,
            (now): Edit<unknown> | null => {
              if (!frameOf(now, id)) {
                const made = makeFrame(now, { stepId: id, photoId: picture });
                if (!made) {
                  throw new Error(
                    `frame takes a shape (not a line), path or text that is not locked; ${id} is not one.`,
                  );
                }
                return made;
              }
              if (!picture) throw new Error('Give the photo in `with`.');
              const made = fillFrame(now, id, picture);
              if (!made) throw new Error(`The frame ${id} is locked.`);
              return made;
            },
            (after) => frameOf(after, id) ?? {},
          );
        }
        if (action === 'replace') {
          const [href] = others ?? [];
          const bytes = href ? dataBytes(href) : null;
          const picture = bytes && pictureSize(bytes);
          const assetId =
            picture && (await deps.svgAssets(context, [href]))[href];
          if (!picture || !assetId) {
            throw new Error(
              'Give the picture in `with`: a data: address of a base64 PNG, JPEG, WebP or GIF.',
            );
          }
          const { photo } = photoOf(deps, context, photoId);
          return edit(
            context,
            photo.id,
            (now) => {
              const made = replaceContents(
                now,
                id,
                { assetId, picture },
                photo.frame,
              );
              if (!made) {
                throw new Error(
                  `replace takes a layer or Pixels that is not locked; ${id} is not one.`,
                );
              }
              return made;
            },
            (_after, made) => ({ stepId: made.result }),
          );
        }
        if (action === 'fit_background') {
          return edit(context, photoId, (photo) => {
            const layer = fitLayerOf(photo, id);
            if (!layer) {
              throw new Error(
                `fit_background takes a layer with a picture on it; ${id} is not one.`,
              );
            }
            return fitToBackground(photo, layer);
          });
        }
        if (action === 'wrap' || action === 'unwrap') {
          return edit(context, photoId, (photo) => {
            const made = setTextWrap(photo, [id, ...(others ?? [])], {
              on: action === 'wrap',
            });
            if (!made && action === 'wrap') {
              throw new Error(
                `wrap takes a shape, path, picture or text that is not locked; ${id} is not one, or wraps already.`,
              );
            }
            return made;
          });
        }
        if (action === 'on_path') {
          const { photo } = photoOf(deps, context, photoId);
          const [path] = others ?? [];
          if (!path) throw new Error('Give the path or shape in `with`.');
          return edit(context, photo.id, (now) => {
            const made = putTextOnPath(now, id, path, photo.frame);
            if (!made) {
              throw new Error(
                `on_path sets text on a path or shape that is not locked; ${id} and ${path} are not those.`,
              );
            }
            return made;
          });
        }
        const { frame } = photoOf(deps, context, photoId).photo;
        return edit(
          context,
          photoId,
          (photo) => {
            const found = find(photo, id);
            const group = found.kind === 'group' ? found.group : null;
            const needGroup = () => {
              if (!group) {
                throw new Error(
                  `${action} works on a layer (a groupId); ${id} is a step.`,
                );
              }
              return group;
            };
            switch (action) {
              case 'lock':
              case 'unlock': {
                const hold = HOLDS.find((each) => each === name);
                if (name && !hold) {
                  throw new Error(`name is one of ${HOLDS.join(', ')}.`);
                }
                if (hold)
                  return holdLayers(photo, [id], hold, action === 'lock');
                const locked = group
                  ? group.locked === true
                  : found.kind === 'step' && found.step.locked === true;
                if (locked === (action === 'lock')) return null;
                return toggleLock(
                  photo,
                  group ? { groupId: group.id } : { stepId: id },
                );
              }
              case 'link':
                if (!others?.length) {
                  throw new Error('Give the layers it goes with in `with`.');
                }
                return tieLayers(photo, [id, ...others]);
              case 'unlink':
                return untieLayers(photo, [id]);
              case 'reset_transform':
                return resetTransform(photo, [id], frame);
              case 'duplicate':
                return duplicate(
                  photo,
                  group
                    ? { kind: 'group', groupId: group.id }
                    : { kind: 'step', stepId: id },
                );
              case 'ungroup':
                return ungroup(photo, needGroup().id);
              case 'rename':
                if (!name) throw new Error('Give the new name.');
                return nameLayer(photo, id, name);
              case 'mark': {
                const mark = LAYER_MARKS.find((each) => each === name) ?? null;
                if (name && !mark) {
                  throw new Error(`name is one of ${LAYER_MARKS.join(', ')}.`);
                }
                return markLayers(photo, [id], mark);
              }
              case 'clip_file':
              case 'unclip_file':
                return setClippingPath(
                  photo,
                  action === 'clip_file' ? id : null,
                );
              case 'overprint':
              case 'knock_out':
                return setOverprint(photo, [id], action === 'overprint');
              case 'pass_through':
              case 'isolate': {
                const layer = needGroup();
                if (!layer.board || layer.adjusts) {
                  throw new Error(
                    `${action} works on a layer that holds things; ${id} is not one (an adjustment layer always passes through).`,
                  );
                }
                return setPassThrough(
                  photo,
                  layer.id,
                  action === 'pass_through',
                );
              }
              case 'break': {
                const made = breakInstance(photo, id, frame);
                if (!made) {
                  throw new Error(
                    `break works on an instance step; ${id} is not one.`,
                  );
                }
                return made;
              }
            }
          },
          (after): JsonObject => {
            if (action === 'break' && after.selection.kind === 'group') {
              return { layerId: after.selection.groupId };
            }
            if (action === 'duplicate') {
              const { selection } = after;
              const copy =
                selection.kind === 'step'
                  ? after.steps.find((step) => step.id === selection.stepId)
                  : undefined;
              return {
                copyId:
                  copy?.toolId === BOARD_TOOL && copy.groupId
                    ? copy.groupId
                    : selection.kind === 'group'
                      ? selection.groupId
                      : (copy?.id ?? null),
              };
            }
            return {};
          },
        );
      },
    }),
  ];
}
