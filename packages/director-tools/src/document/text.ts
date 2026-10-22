// Styles on parts of a text as a tool: Photoshop's Character and Paragraph
// panels on the letters chosen, found by the words in them (or by letter
// ranges), and the text edited in place with its styles moving along. One
// undo a call, proposed or applied as every other edit.

import { type Tool, tool } from '@photo/director-mcp';
import {
  editText,
  findInText,
  type PhotoDocument,
  styleParagraphs,
  styleText,
  touchType,
} from '@photo/doc';
import { TEXT_FONTS } from '@photo/engine';
import { z } from 'zod';

import { CharacterStyleInput, ParagraphStyleInput } from '../schema';
import type { Editing } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId } from './target';

const FONTS = new Set(TEXT_FONTS.map((font) => String(font.value)));

/** A font as the layer takes it: "Inter" is the Google family "g:Inter". */
export const fontValue = (font: string) =>
  FONTS.has(font) || !FONTS.has(`g:${font}`) ? font : `g:${font}`;

type Range = { start: number; end: number };

/** The letters chosen: every place `find` is (or only its `occurrence`th), or the ranges given. */
export function chosen(
  photo: PhotoDocument,
  stepId: string,
  find: string | null,
  occurrence: number | null,
  ranges: Range[] | null,
): Range[] | string {
  if (find === null) return ranges ?? [];
  const found = findInText(photo, stepId, find);
  if (!found.length) return `"${find}" is not in the text.`;
  if (occurrence === null) return found;
  return found[occurrence]
    ? [found[occurrence]]
    : `"${find}" is not there ${occurrence + 1} times.`;
}

export function textTools(deps: Editing): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'text_style',
      title: 'Text styles',
      description:
        'Character and paragraph settings on parts of one text layer, as Photoshop’s panels set them on letters selected. `at` chooses: the letters of `find` (every place, or its `occurrence`th from 0), `ranges` (letters from 0, end not included) or, for "paragraphs", paragraphs by number from 0; all when null. "characters" sets `style`’s character settings (null leaves one; `clear` takes ones back to the layer’s); "paragraphs" its paragraph settings; "edit" replaces the letters chosen with `text` (a range’s start to insert), styles moving with their letters; "touch" is Illustrator’s Touch Type on one letter: moved, scaled, turned by `touch`, added to what it has, the letters after it staying. Returns what changed.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          stepId: z.string().min(1).describe('The text step.'),
          action: z.enum(['characters', 'paragraphs', 'edit', 'touch']),
          at: z
            .object({
              find: z
                .string()
                .min(1)
                .optional()
                .describe('Words in the text: their letters.'),
              occurrence: z
                .number()
                .int()
                .min(0)
                .optional()
                .describe('Only this place of `find`, from 0.'),
              ranges: z
                .array(
                  z.object({
                    start: z.number().int().min(0).describe('First letter.'),
                    end: z.number().int().min(0).describe('After the last.'),
                  }),
                )
                .optional()
                .describe('Letters, when not by `find`.'),
              paragraphs: z
                .array(z.number().int().min(0))
                .optional()
                .describe('"paragraphs": which.'),
            })
            .nullable()
            .describe('Which letters or paragraphs; all when null.'),
          style: z
            .object({
              ...CharacterStyleInput,
              ...ParagraphStyleInput,
              clear: z
                .array(z.enum(Object.keys(CharacterStyleInput) as [string]))
                .optional()
                .describe('Character settings back to the layer’s.'),
            })
            .nullable()
            .describe('What to set: only what changes.'),
          text: z.string().nullable().describe('"edit": the new letters.'),
          touch: z
            .object({
              letter: z.number().int().min(0).describe('Which, from 0.'),
              move: z
                .array(z.number())
                .length(2)
                .nullish()
                .describe('Along the line and up, % of its size.'),
              scale: z
                .number()
                .min(1)
                .max(1000)
                .nullish()
                .describe('% of its size now.'),
              rotate: z
                .number()
                .min(-360)
                .max(360)
                .nullish()
                .describe('°, counterclockwise.'),
            })
            .nullish()
            .describe('"touch": the letter and what to do to it.'),
        })
        .describe('Which text, which letters, and what to do.'),
      run: async (input, context) => {
        const { stepId, action } = input;
        const at = input.at;
        const pick = (now: PhotoDocument) =>
          chosen(
            now,
            stepId,
            at?.find ?? null,
            at?.occurrence ?? null,
            at?.ranges ?? null,
          );
        if (action === 'paragraphs') {
          const paragraph = Object.fromEntries(
            Object.entries(input.style ?? {}).filter(
              ([key, value]) => value != null && key in ParagraphStyleInput,
            ),
          );
          return edit(
            context,
            input.photoId,
            (now) =>
              styleParagraphs(now, stepId, at?.paragraphs ?? [], paragraph),
            undefined,
            {
              unchanged: 'Nothing changed: not a text step, or set so already.',
            },
          );
        }
        if (action === 'touch') {
          const { touch } = input;
          if (!touch) throw new Error('touch takes `touch`: a letter and how.');
          return edit(
            context,
            input.photoId,
            (now) =>
              touchType(now, stepId, touch.letter, {
                ...(touch.move
                  ? { move: { x: touch.move[0], y: touch.move[1] } }
                  : {}),
                ...(touch.scale != null ? { scale: touch.scale } : {}),
                ...(touch.rotate != null ? { rotate: touch.rotate } : {}),
              }),
            undefined,
            {
              unchanged:
                'Nothing changed: not a text step, no such letter, or nothing to do.',
            },
          );
        }
        if (action === 'edit') {
          const text = input.text ?? '';
          return edit(
            context,
            input.photoId,
            (now) => {
              const picked = pick(now);
              if (typeof picked === 'string') throw new Error(picked);
              if (!picked.length) {
                throw new Error('edit takes `find` or `ranges`.');
              }
              // From the last place back, so the places before stay where they are.
              let photo = now;
              let made = null;
              for (const range of [...picked].sort(
                (a, b) => b.start - a.start,
              )) {
                const next = editText(
                  photo,
                  stepId,
                  range.start,
                  range.end,
                  text,
                );
                if (!next) return null;
                photo = { ...photo, steps: next.steps };
                made = next;
              }
              return made;
            },
            undefined,
            {
              unchanged: 'Nothing changed: not a text step, or the same text.',
            },
          );
        }
        const style: Record<string, unknown> = {};
        const { clear, ...given } = input.style ?? {};
        for (const [key, value] of Object.entries(given)) {
          if (value == null || !(key in CharacterStyleInput)) continue;
          style[key] =
            key === 'font' && typeof value === 'string'
              ? fontValue(value)
              : value;
        }
        for (const key of clear ?? []) style[key] = null;
        return edit(
          context,
          input.photoId,
          (now) => {
            const picked = pick(now);
            if (typeof picked === 'string') throw new Error(picked);
            return styleText(now, stepId, picked, style);
          },
          undefined,
          { unchanged: 'Nothing changed: not a text step, or set so already.' },
        );
      },
    }),
  ];
}
