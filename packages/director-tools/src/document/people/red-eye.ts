// Red eyes as a tool: what a flash left in people's eyes, or the shine in a
// pet's, found where it is pointed at or in every face's eyes, and marked on
// one layer. The edit goes to the window as every other edit does.

import { type Tool, tool } from '@photo/director-mcp';
import { eyesOf, type FlowProblem, redEyeFlow } from '@photo/doc';
import { z } from 'zod';

import type { Editing, WindowPorts } from '../deps';
import { editHelpers, preparedOr } from '../hand-over';
import { PhotoId, photoOf } from '../target';

const said = ({ problem }: FlowProblem) =>
  problem === 'no-face'
    ? 'No face was found; point at the eyes with `at`.'
    : problem === 'already'
      ? 'Those eyes are fixed already.'
      : 'No pupil a flash lit was found there; nothing was changed.';

const Amount = (what: string) =>
  z.number().int().min(0).max(100).optional().describe(what);

export function redEyeTools(deps: Editing & WindowPorts): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'red_eye',
      title: 'Fix red eyes',
      description:
        'Takes the red a flash left out of eyes, or the shine out of a pet’s: with no `at`, in the eyes of every face found; with it, at those places. The pupil is found by itself: red clothes, lips and eyes without red stay. All eyes of a kind go on one layer. Returns its stepId and how many eyes were fixed.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          eyes: z
            .enum(['person', 'pet'])
            .default('person')
            .describe('Whose. A pet’s need `at`.'),
          at: z
            .array(z.array(z.number()).length(2))
            .nullish()
            .describe('One x, y (0–1) an eye, on or beside its pupil.'),
          set: z
            .object({
              pupil: Amount('How far out of the pupil’s middle, 50.'),
              darken: Amount('How dark it turns, 50.'),
              catchlight: z
                .boolean()
                .optional()
                .describe('pet: a small light put back in it, on.'),
            })
            .strict()
            .optional()
            .describe('Of all the eyes on that layer.'),
        })
        .describe('Which eyes, and how.'),
      run: async ({ photoId, eyes, at, set }, context) => {
        if (eyes === 'pet' && !at?.length) {
          throw new Error('Point at a pet’s eyes with `at`.');
        }
        const { photo } = photoOf(deps, context, photoId);
        const ready = preparedOr(
          await redEyeFlow(
            photo.document,
            {
              kind: eyes === 'pet' ? 'pet' : 'red',
              at: at?.length ? at.map(([x, y]) => ({ x, y })) : 'faces',
              set,
            },
            deps.ports(context, photo.id),
          ),
          said,
        );
        return edit(context, photo.id, ready.make, (after, made) => {
          const { stepId, eyes: fixed } = made.result;
          const step = after.steps.find(({ id }) => id === stepId);
          return {
            stepId,
            fixed: fixed.length,
            ...(at && fixed.length < at.length
              ? { note: 'The others had no red in them, or were fixed.' }
              : {}),
            eyes: step ? eyesOf(step).length : fixed.length,
          };
        });
      },
    }),
  ];
}
