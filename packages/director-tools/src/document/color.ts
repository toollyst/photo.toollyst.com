// Color management as a tool (Photoshop's Edit › Color Settings for CMYK,
// View › Proof Setup): the press the photo is separated and proofed for,
// kept with the photo under `layout.color`. render_photo's `proof` shows it,
// check's `gamut` measures what will not print, sample says each color's
// ink, export's "cmyk" separates with it.

import { type Tool, tool } from '@photo/director-mcp';
import { type ColorChange, colorSettings, setColorSettings } from '@photo/doc';
import {
  INTENTS,
  MAX_TRAP,
  PAPERS,
  type PrintPaper,
  pressAsset,
  resolveColor,
} from '@photo/engine';
import { z } from 'zod';

import { holdAsset } from '../assets';
import type { Editing } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId } from './target';

/** A printer's profile as base64 bytes, kept as the press; throws when it is no such profile. */
function pressFrom(base64: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const { press, blob } = pressAsset(bytes);
  // Its tables, held for the edit that names them (`assets.ts`).
  holdAsset(press.asset, blob);
  return press;
}

export function colorTools(deps: Editing): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'color_settings',
      title: 'Color settings',
      description:
        'Sets the press the photo is separated and proofed for (Custom CMYK: the paper, dot gain %, gcr or ucr, black generation, black and total ink limits %; or `profile`, a printer’s own .icc, RGB or CMYK), the rendering intent and black point compensation, and how proofs show the paper and the ink; the export format cmyk separates with it. render_photo’s proof shows it: colors as printed, change (what differs, stronger the more), c, m, y or k (one plate), over (past the ink limit), gamut (unprintable in gray). null leaves a value; reset first puts back the defaults. Returns every setting.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          reset: z.boolean().nullable().describe('Back to the defaults first.'),
          cmyk: z
            .object({
              inks: z
                .enum(PAPERS as [PrintPaper, ...PrintPaper[]])
                .nullable()
                .optional()
                .describe(
                  'The paper: coated, uncoated or news, its dot gain and ink limit with it unless given.',
                ),
              dotGain: z.number().min(0).max(40).nullable(),
              separation: z.enum(['gcr', 'ucr']).nullable(),
              blackGeneration: z
                .enum(['none', 'light', 'medium', 'heavy', 'maximum'])
                .nullable(),
              blackLimit: z.number().min(0).max(100).nullable(),
              totalLimit: z.number().min(200).max(400).nullable(),
            })
            .nullable()
            .describe('The press.'),
          overprintBlack: z
            .boolean()
            .nullish()
            .describe('Plain black over what is under it, not cut out of it.'),
          trap: z
            .number()
            .min(0)
            .max(MAX_TRAP)
            .nullish()
            .describe('mm spot colors and what they meet overlap.'),
          profile: z
            .string()
            .nullable()
            .optional()
            .describe(
              'A printer’s .icc file, base64, as the press; "" takes it away.',
            ),
          intent: z
            .enum(INTENTS as [string, ...string[]])
            .nullable()
            .describe(
              'perceptual, relative (colorimetric), saturation, absolute.',
            ),
          blackPoint: z
            .boolean()
            .nullable()
            .describe('Black point compensation.'),
          proof: z
            .object({
              paper: z
                .boolean()
                .nullable()
                .describe('Simulate the paper color.'),
              ink: z.boolean().nullable().describe('Simulate black ink.'),
            })
            .nullable(),
        })
        .describe('What to set.'),
      run: async (
        {
          photoId,
          reset,
          cmyk,
          intent,
          blackPoint,
          overprintBlack,
          trap,
          proof,
          profile,
        },
        context,
      ) => {
        const press =
          profile === '' ? null : profile ? pressFrom(profile) : undefined;
        const given = <T>(value: T | null | undefined) =>
          value === null ? undefined : value;
        const change: ColorChange = {
          ...(press !== undefined ? { press } : {}),
          ...(cmyk
            ? {
                cmyk: Object.fromEntries(
                  Object.entries(cmyk).filter(([, v]) => v != null),
                ),
              }
            : {}),
          ...(intent ? { intent: intent as ColorChange['intent'] } : {}),
          ...(given(blackPoint) !== undefined ? { blackPoint } : {}),
          ...(overprintBlack != null ? { overprintBlack } : {}),
          ...(trap != null ? { trap } : {}),
          ...(proof
            ? {
                proof: Object.fromEntries(
                  Object.entries(proof).filter(([, v]) => v !== null),
                ),
              }
            : {}),
        };
        return edit(
          context,
          photoId,
          (photo) => {
            if (!reset) return setColorSettings(photo, change);
            const cleared = setColorSettings(photo, {
              cmyk: null,
              press: null,
              intent: null,
              blackPoint: null,
              overprintBlack: null,
              trap: null,
              proof: null,
            });
            const base = cleared
              ? { ...photo, layout: cleared.layout ?? photo.layout }
              : photo;
            const set = setColorSettings(base, change);
            return set ?? cleared;
          },
          (after) => {
            const now = colorSettings(after);
            const { overprintBlack, trap } = now;
            return {
              color: {
                ...resolveColor(now),
                ...(overprintBlack ? { overprintBlack } : {}),
                ...(trap ? { trap } : {}),
              },
            };
          },
          { unchanged: 'Nothing changed: set so already.' },
        );
      },
    }),
  ];
}
