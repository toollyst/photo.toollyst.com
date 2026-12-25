// What a blur by depth keeps in focus, as a tool: doc's depthFocusFlow, the
// one a person's press goes through, so the same place gives both the same.

import { type JsonObject, type Tool, tool } from '@photo/director-mcp';
import {
  depthFocusFlow,
  depthFocusProps,
  type FlowProblem,
  isUnfocused,
  type PhotoDocument,
} from '@photo/doc';
import type { DepthFocus } from '@photo/engine';
import { z } from 'zod';

import type { ModelsDeps } from '../models/provider';
import type { Editing, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { haveModels } from './models';
import { PhotoId, photoOf } from './target';

/** Why there is nothing to focus on, in the agent's words. */
function problemOf(problem: FlowProblem): string {
  switch (problem.problem) {
    case 'clear':
      return 'Nothing of the photo shows there: pick a place on it.';
    default:
      return 'stepId is not a blur by depth of this photo: set_values {"method":"depth"} on a layer:blur makes it one.';
  }
}

/** What is told with a step that blurs by depth with nothing said of what stays sharp. */
export const unfocusedNote = (
  after: PhotoDocument,
  stepId: string,
): JsonObject => {
  const step = after.steps.find(({ id }) => id === stepId);
  return step && isUnfocused(step)
    ? {
        note: 'It keeps sharp only what is nearest: focus_blur focuses it on a place, a box or the subject.',
      }
    : {};
};

const Part = z.number().min(0).max(1);

export function blurTools(deps: Editing & WindowPorts & ModelsDeps): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'focus_blur',
      title: 'Focus a blur by depth',
      description:
        'Focuses a layer:blur of method "depth": on what is at a place (`widen`: that and what is in focus already), on what is in a box, or, with neither, on what is nearest toward the middle, most often the subject. Its depth model downloads the first time. Returns focalDepth, depthRange and depthFade (0 the photo’s nearest, 100 its farthest).',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        stepId: z.string().min(1).describe('The blur, from get_photo.'),
        at: z
          .object({
            x: Part.describe('From the left.'),
            y: Part.describe('From the top.'),
          })
          .nullable()
          .default(null)
          .describe('A place of the picture, 0–1.'),
        widen: z
          .boolean()
          .default(false)
          .describe('Keeps what is in focus, and adds what is `at`.'),
        box: z
          .object({ x: Part, y: Part, width: Part, height: Part })
          .nullable()
          .default(null)
          .describe(
            'Round what to focus on, 0–1; what shows between its parts is left out.',
          ),
      }),
      run: async ({ photoId, stepId, at, widen, box }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        await haveModels(deps, context, ['depth'], 'Nothing was focused');
        const ready = preparedOr(
          await depthFocusFlow(
            photo.document,
            stepId,
            at ? { at, widen } : box ? { box } : null,
            deps.ports(context, photo.id),
          ),
          problemOf,
        );
        return edit(
          context,
          photo.id,
          ready.make,
          (_after, made): JsonObject =>
            Object.fromEntries(
              depthFocusProps(made.result as DepthFocus).map(
                ([path, value]) => [path.replace('layer.', ''), value],
              ),
            ),
          { unchanged: 'Nothing changed: that is in focus already.' },
        );
      },
    }),
  ];
}
