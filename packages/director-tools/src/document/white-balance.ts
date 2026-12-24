// The white balance dropper as a tool: a place of the photo that should be
// gray, and the temperature and tint that make it gray (doc's
// whiteBalanceFlow, the one a person's dropper uses), so the same place
// gives both the same values.

import { type JsonObject, type Tool, tool } from '@photo/director-mcp';
import {
  type FlowProblem,
  type PickedWhiteBalance,
  whiteBalanceFlow,
} from '@photo/doc';
import { z } from 'zod';

import type { Editing, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { heldSaid } from './held';
import { PhotoId, photoOf } from './target';

/** Why a place gives no white balance, in the agent's words. */
function problemOf(problem: FlowProblem): string {
  switch (problem.problem) {
    case 'too-bright':
      return 'It is clipped or nearly white there, so its color says nothing: pick a gray that is not blown out.';
    case 'too-dark':
      return 'It is too dark there to read a color: pick a lighter gray.';
    case 'clear':
      return 'Nothing of the photo shows there: pick a place on it.';
    case 'blank':
      return 'There is no photo under the layers, only an empty canvas, and that is all these values would change. To correct a picture on a layer, add layer:adjust or layer:balance with its layerId.';
    case 'held':
      return heldSaid(problem.held);
    default:
      return 'The white balance could not be read there.';
  }
}

const Part = z.number().min(0).max(1);

export function whiteBalanceTools(deps: Editing & WindowPorts): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'pick_white_balance',
      title: 'White balance dropper',
      description:
        'Lightroom’s White Balance Selector: sets the photo’s temperature and tint so the place `at` (0–1 of the picture; something that should be a neutral gray) comes out gray. On a RAW they are set on its camera data (layer:raw), else on its Adjust. Text and shapes over it are looked through. Returns both values; `short` when the sliders ran out and some of the cast is left.',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        at: z
          .object({
            x: Part.describe('From the left.'),
            y: Part.describe('From the top.'),
          })
          .describe('The place that should be gray.'),
      }),
      run: async ({ photoId, at }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const ready = preparedOr(
          await whiteBalanceFlow(
            photo.document,
            at,
            deps.ports(context, photo.id),
          ),
          problemOf,
        );
        return edit(
          context,
          photo.id,
          ready.make,
          (_after, made): JsonObject => {
            const { short, ...values } = made.result as PickedWhiteBalance;
            return { ...values, ...(short ? { short } : {}) };
          },
          { unchanged: 'Nothing changed: it is gray there already.' },
        );
      },
    }),
  ];
}
