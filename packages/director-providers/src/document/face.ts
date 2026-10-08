// Faces as tools: what faces a photo has (a model on the device finds them,
// in the window), and reshaping one. The edit goes to the window as every
// other edit does. How words like "a little slimmer" become settings is
// help("faces") (FACE_WORDS), read only when needed.

import { jsonResult, type Tool, tool } from '@photo/director';
import { type FaceShape, outlineChange } from '@photo/engine';
import {
  FACE_SETTINGS,
  faceFlow,
  faceShapeOf,
  faceStepFor,
  orderFaces,
} from '@photo/engine-director';
import { z } from 'zod';

import type { Editing, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { PhotoId, photoOf } from './target';

/** How a person's words about a face become settings: help("faces"). */
export const FACE_WORDS = [
  'Faces (photo.getScene finds them, photo.reshapeFace changes one). Settings are −100–100, 0 as found; it looks natural up to about ±30.',
  'Which face: 1 is the leftmost; getScene gives each one’s box (0–1), so "the one on the right" or "the child" is picked by box. With several faces and no clue, ask.',
  'How much (A): a touch / 살짝 15 · a little / 조금 25 · some / 보통 35 · a lot / 많이 50 · very / 아주 70. "More" / "더" is `by` the same again; "back" / "원래대로" sets 0.',
  'Words → settings (A as above, default "a little"):',
  '  slimmer or smaller face / 얼굴 작게·갸름하게: width −A, jawline −0.8A (the face; say so, and offer head if they meant the whole head)',
  '  smaller head / 소두 / 머리 작게: head −A',
  '  V line / 턱선 / sharper jaw: jawline −A',
  '  longer chin / 턱 길게: chin +A; shorter chin: chin −A',
  '  bigger eyes / 눈 크게: eyeSize +0.8A; smaller eyes: eyeSize −0.8A',
  '  eyes farther apart: eyeDistance +0.6A; closer: eyeDistance −0.6A',
  '  smile / 웃게 / 입꼬리: smile +A; wider mouth: mouthWidth +A; smaller mouth / 입 작게: mouthWidth −A',
  '  taller forehead / 이마 넓게: forehead +A; lower forehead: forehead −A',
  'Say what you set in the person’s words ("a little slimmer: width −25, jawline −20"), then render_photo with a region on the face to look.',
].join('\n');

const Setting = (what: string) =>
  z.number().int().min(-100).max(100).optional().describe(what);

const Settings = z
  .object({
    width: Setting('Face width; below 0 slimmer.'),
    jawline: Setting('Below 0 a softer, V-shaped jaw.'),
    chin: Setting('Above 0 a longer chin.'),
    forehead: Setting('Above 0 a taller forehead.'),
    head: Setting('The whole head; below 0 smaller.'),
    eyeSize: Setting('Above 0 bigger eyes.'),
    eyeDistance: Setting('Above 0 eyes farther apart.'),
    smile: Setting('Above 0 the mouth’s corners lifted.'),
    mouthWidth: Setting('Above 0 a wider mouth.'),
  })
  .strict();

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** The settings that are not 0. */
const changedOf = (shape: FaceShape) =>
  Object.fromEntries(
    FACE_SETTINGS.filter((key) => shape[key]).map((key) => [key, shape[key]]),
  );

export function faceTools(deps: Editing & WindowPorts): Tool[] {
  const { edit, added } = editHelpers(deps);
  return [
    tool({
      name: 'get_scene',
      title: 'Find the faces in a photo',
      description:
        'The faces on the picture under the layers, found by a model on this device (downloaded once, a few MB): for each, its number (1 is the leftmost), its box (0–1 of the photo) and, if it has been reshaped, its face layer’s stepId and settings. Use the numbers with reshape_face.',
      scope: 'read',
      readOnly: true,
      input: z.object({ photoId: PhotoId }).describe('The photo.'),
      run: async ({ photoId }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const found = orderFaces(await deps.ports(context, photo.id).faces());
        return jsonResult({
          photoId: photo.id,
          faces: found.map((face, i) => {
            const step = faceStepFor(photo.document, face);
            const shape = step ? changedOf(faceShapeOf(step)) : {};
            return {
              face: i + 1,
              box: {
                x: round3(face.box.x),
                y: round3(face.box.y),
                width: round3(face.box.width),
                height: round3(face.box.height),
              },
              ...(step ? { stepId: step.id, settings: shape } : {}),
            };
          }),
          ...(found.length ? {} : { note: 'No face was found.' }),
        });
      },
    }),
    tool({
      name: 'reshape_face',
      title: 'Reshape a face',
      description:
        'Slimmer or wider, a softer jaw, a longer chin, a smaller head, bigger eyes, a smile: one face’s settings, in its own face layer under every other layer (text on top is not bent). `set` gives values, `by` adds to what they are. help("faces") turns words like "a little slimmer" into settings. Returns the face layer’s stepId and how far the outline moved.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          face: z
            .number()
            .int()
            .min(1)
            .default(1)
            .describe('Which face, from get_scene: 1 is the leftmost.'),
          set: Settings.optional().describe('Settings to set, −100–100.'),
          by: Settings.optional().describe(
            'Settings to change by this much, for "more" or "less".',
          ),
        })
        .describe('The face and its settings.'),
      run: async ({ photoId, face, set, by }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const flow = await faceFlow(
          photo.document,
          { face, set, by },
          deps.ports(context, photo.id),
        );
        const ready = preparedOr(flow, (problem) =>
          problem.problem === 'no-face'
            ? problem.count
              ? `There is no face ${face}: ${problem.count} ${problem.count === 1 ? 'face was' : 'faces were'} found. get_scene lists them.`
              : 'No face was found in this photo.'
            : 'The face could not be reshaped.',
        );
        return edit(
          context,
          photo.id,
          ready.make,
          (after, made) => {
            const step = after.steps.find((each) => each.id === made.result);
            if (!step) return added(after, made);
            const shape = faceShapeOf(step);
            const points = step.values.points as number[];
            const strong = FACE_SETTINGS.some(
              (key) => Math.abs(shape[key]) > 30,
            );
            return {
              ...added(after, made),
              settings: changedOf(shape),
              outlineMoves: `${outlineChange(points, shape, photo.frame.width, photo.frame.height)}% of the face width`,
              ...(strong
                ? {
                    note: 'Past ±30 it may look unnatural; look with render_photo.',
                  }
                : {}),
            };
          },
          {
            unchanged: 'Nothing changed: the face already has those settings.',
          },
        );
      },
    }),
  ];
}
