// The text in a photo as tools: what it says and where, and lines of it
// taken away and put there again as text layers. The edit goes to the
// window as every other edit does.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import {
  findWordsFlow,
  linesApart,
  settable,
  wordsToTextFlow,
} from '@photo/doc';
import type { WordLine } from '@photo/engine';
import { z } from 'zod';

import type { Editing, PhotoAccess, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { PhotoId, photoOf } from './target';

const NONE = 'There is no text in the photo that can be read.';
const share = (n: number) => Math.round(n * 1e4) / 1e4;

/** A line as an agent reads it: its number, what it says, and its box, 0–1, turned about its middle. */
const told = (
  { text, sure, x, y, width, height, angle }: WordLine,
  index: number,
  on: { width: number; height: number },
) => ({
  line: index,
  text,
  at: [share(x / on.width), share(y / on.height)],
  size: [share(width / on.width), share(height / on.height)],
  ...(Math.abs(angle) >= 1 ? { angle: Math.round(angle * 10) / 10 } : {}),
  ...(sure < 0.8 ? { sure: Math.round(sure * 100) / 100 } : {}),
});

export function photoTextTools(
  deps: PhotoAccess & Editing & WindowPorts,
): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'read_text',
      title: 'Read the text in the photo',
      description:
        'The lines of text that are part of the picture (a sign, a poster, a screenshot), from the top: line (its number), text, at (its middle, 0–1), size (0–1), angle in degrees when it is turned, sure when a letter may be wrong. Korean, English and numbers. Text layers are not told of: get_photo has those.',
      scope: 'read',
      readOnly: true,
      input: z.object({ photoId: PhotoId }),
      run: async ({ photoId }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const found = await findWordsFlow(
          photo.document,
          deps.ports(context, photo.id),
        );
        return jsonResult({
          lines:
            'problem' in found
              ? []
              : found.lines.map((line, i) => told(line, i, found)),
        });
      },
    }),
    tool({
      name: 'text_to_layer',
      title: 'Photo text to layers',
      description:
        'Takes lines of the picture’s own text (read_text) away and puts them there again as text layers, in the same place, size, color and turn, in the font most like it: then set_values changes the words. Returns each text’s stepId, its font, and `others`: fonts nearly as like, for set_values "layer.font".',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        lines: z
          .array(z.number().int().min(0))
          .nullish()
          .describe('The numbers read_text gives; null for every line.'),
        fill: z
          .enum(['texture', 'model'])
          .nullish()
          .describe(
            'What fills where they were on what is no plain wall: null or "texture", what is round it; "model", the remove model.',
          ),
      }),
      run: async ({ photoId, lines, fill }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const ports = deps.ports(context, photo.id);
        const found = await findWordsFlow(photo.document, ports);
        if ('problem' in found) throw new Error(NONE);
        const wanted = lines ?? found.lines.map((_, i) => i);
        const missing = wanted.find((i) => !found.lines[i]);
        if (missing !== undefined) {
          throw new Error(
            `There is no line ${missing}: read_text tells ${found.lines.length}, from 0.`,
          );
        }
        const apart = (
          await linesApart(
            photo.document,
            wanted.map((i) => found.lines[i]),
            ports,
          )
        ).filter(settable);
        const flow = wordsToTextFlow(
          photo.document,
          { lines: apart, fill: fill ?? 'texture' },
          ports,
        );
        const { make } = preparedOr(flow, () => NONE);
        return edit(context, photo.id, make, (_after, made) => ({
          texts: made.result.textIds.map((stepId, i) => ({
            stepId,
            text: apart[i].line.text,
            font: apart[i].fonts[0].font,
            others: apart[i].fonts.slice(1, 6).map(({ font }) => font),
          })),
        }));
      },
    }),
  ];
}
