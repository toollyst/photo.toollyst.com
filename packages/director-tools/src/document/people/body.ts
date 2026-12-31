// Bodies as a tool: reshaping one (shoulders, arms, waist, hips, thighs,
// longer legs). get_scene with bodies: true numbers them. The edit goes to
// the window as every other edit does. How words like "a little slimmer
// waist" or "다리 길게" become settings is help("bodies") (BODY_WORDS).

import { type Tool, tool } from '@photo/director-mcp';
import {
  BODY_SETTINGS,
  bodyFlow,
  bodyShapeOf,
  changedBody,
  type FlowProblem,
} from '@photo/doc';
import { z } from 'zod';

import type { Editing, WindowPorts } from '../deps';
import { editHelpers, preparedOr } from '../hand-over';
import { PhotoId, photoOf } from '../target';
import { Background, BENDS_WITH_THEM, notesOf } from './face';

/** How a person's words about a body become settings: help("bodies"). */
export const BODY_WORDS = [
  'Bodies: photo.getScene({ photoId?, bodies: true }) → { bodies: [{ body, box }] }, then photo.reshapeBody({ photoId?, body, set?, by? }); do both in one run. Settings are −100–100, 0 as found; it looks natural up to about ±30.',
  'Which body: getScene lists them left to right (1 is the leftmost) with each one’s box (0–1). With several and no clue, ask.',
  'How much (A): a touch / 아주 살짝 15 · a little / 조금, 살짝 25 · some / 보통 35 · a lot / 많이 50. "More" / "더" is `by` the same again; "back" / "원래대로" sets 0.',
  'Words → settings (A as above, default "a little"):',
  '  slimmer waist / 허리 잘록하게: waist −A · slimmer body / 날씬하게: waist −A, hips −0.6A, thighs −0.6A, arms −0.5A',
  '  narrower hips / 골반 줄이기: hips −A; wider hips: hips +A',
  '  slimmer legs, thighs / 다리 얇게·허벅지: thighs −A · slimmer arms / 팔뚝 얇게: arms −A',
  '  broader shoulders / 어깨 넓게: shoulders +A; narrower: shoulders −A',
  '  longer legs, taller / 다리 길게·키 크게: legs +A (everything below the hips moves down; the feet may need room at the bottom)',
  'Example, "a little slimmer waist and longer legs": const { bodies } = await photo.getScene({ bodies: true }); return photo.reshapeBody({ body: 1, set: { waist: -25, legs: 20 } });',
  'What is behind the person stays as it is (a door frame beside the waist stays straight; set: { background: false } bends it with them); longer legs stretch the ground and walls beside them too.',
].join('\n');

const Setting = (what: string) =>
  z.number().int().min(-100).max(100).optional().describe(what);

const Settings = z
  .object({
    shoulders: Setting('Below 0 narrower shoulders.'),
    arms: Setting('Below 0 slimmer arms.'),
    waist: Setting('Below 0 a slimmer waist.'),
    hips: Setting('Below 0 narrower hips.'),
    thighs: Setting('Below 0 slimmer thighs and calves.'),
    legs: Setting('Above 0 longer legs.'),
  })
  .strict();

const SetSettings = Settings.extend({ background: Background });

/** A body number that isn't there, in the agent's words. */
const noBody = (body: number, problem: FlowProblem) =>
  problem.problem === 'no-body'
    ? problem.count
      ? `There is no body ${body}: ${problem.count} ${problem.count === 1 ? 'body was' : 'bodies were'} found. get_scene with bodies: true lists them.`
      : 'No body was found in this photo.'
    : null;

export function bodyTools(deps: Editing & WindowPorts): Tool[] {
  const { edit, added } = editHelpers(deps);
  return [
    tool({
      name: 'reshape_body',
      title: 'Reshape a body',
      description:
        'A slimmer waist, narrower hips, slimmer thighs or arms, broader shoulders, longer legs: one body’s settings, in its own body layer under every other layer. `set` gives values, `by` adds to what they are. get_scene with bodies: true numbers the bodies; help("bodies") turns words into settings. Returns the body layer’s stepId and its settings.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          body: z
            .number()
            .int()
            .min(1)
            .default(1)
            .describe('Which body, from get_scene: 1 is the leftmost.'),
          set: SetSettings.optional().describe('Settings to set, −100–100.'),
          by: Settings.optional().describe(
            'Settings to change by this much, for "more" or "less".',
          ),
        })
        .describe('The body and its settings.'),
      run: async ({ photoId, body, set, by }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const flow = await bodyFlow(
          photo.document,
          { body, set, by },
          deps.ports(context, photo.id),
        );
        const ready = preparedOr(
          flow,
          (problem) =>
            noBody(body, problem) ?? 'The body could not be reshaped.',
        );
        return edit(
          context,
          photo.id,
          ready.make,
          (after, made) => {
            const step = after.steps.find((each) => each.id === made.result);
            if (!step) return added(after, made);
            const shape = bodyShapeOf(step);
            const strong = BODY_SETTINGS.some(
              (key) => Math.abs(shape[key]) > 30,
            );
            return {
              ...added(after, made),
              settings: changedBody(shape),
              ...notesOf([
                strong &&
                  'Past ±30 it may look unnatural; look with render_photo.',
                shape.background &&
                  BODY_SETTINGS.some((key) => key !== 'legs' && shape[key]) &&
                  !step.values.person &&
                  BENDS_WITH_THEM,
              ]),
            };
          },
          {
            unchanged: 'Nothing changed: the body already has those settings.',
          },
        );
      },
    }),
  ];
}
