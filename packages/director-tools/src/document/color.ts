// Color management as a tool (Photoshop's Edit › Color Settings for CMYK,
// View › Proof Setup): the press the photo is separated and proofed for,
// kept with the photo under `layout.color`. render_photo's `proof` shows it,
// check's `gamut` measures what will not print, sample says each color's
// ink, export's "cmyk" separates with it.

import { type Tool, tool } from '@photo/director-mcp';
import { type ColorChange, colorSettings, setColorSettings } from '@photo/doc';
import { INTENTS, resolveColor } from '@photo/engine';
import { z } from 'zod';

import type { Editing } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId } from './target';

export function colorTools(deps: Editing): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'color_settings',
      title: 'Color settings',
      description:
        'Sets the press the photo is separated and proofed for (Custom CMYK: dot gain %, gcr or ucr, black generation, black and total ink limits %), the rendering intent and black point compensation, and how proofs show the paper and the ink; the export format cmyk separates with it. null leaves a value; reset first puts back the defaults. Returns every setting.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          reset: z.boolean().nullable().describe('Back to the defaults first.'),
          cmyk: z
            .object({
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
        { photoId, reset, cmyk, intent, blackPoint, proof },
        context,
      ) => {
        const given = <T>(value: T | null | undefined) =>
          value === null ? undefined : value;
        const change: ColorChange = {
          ...(cmyk
            ? {
                cmyk: Object.fromEntries(
                  Object.entries(cmyk).filter(([, v]) => v !== null),
                ),
              }
            : {}),
          ...(intent ? { intent: intent as ColorChange['intent'] } : {}),
          ...(given(blackPoint) !== undefined ? { blackPoint } : {}),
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
              intent: null,
              blackPoint: null,
              proof: null,
            });
            const base = cleared
              ? { ...photo, layout: cleared.layout ?? photo.layout }
              : photo;
            const set = setColorSettings(base, change);
            return set ?? cleared;
          },
          (after) => ({ color: resolveColor(colorSettings(after)) }),
          { unchanged: 'Nothing changed: set so already.' },
        );
      },
    }),
  ];
}
