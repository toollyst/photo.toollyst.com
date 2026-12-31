// Faces as tools: what faces a photo has (a model on the device finds them,
// in the window), and reshaping one or smoothing its skin. The edit goes to
// the window as every other edit does. How words like "a little slimmer" or
// "피부 보정" become settings is help("faces") (FACE_WORDS), read only when
// needed.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import {
  bodyShapeOf,
  bodyStepFor,
  changedBody,
  changedSettings,
  FACE_SETTINGS,
  type FlowProblem,
  faceFlow,
  faceShapeOf,
  faceStepFor,
  facesMove,
  orderBodies,
  orderFaces,
} from '@photo/doc';
import { type FaceChange, faceChange } from '@photo/engine';
import { z } from 'zod';

import type { Editing, WindowPorts } from '../deps';
import { editHelpers, preparedOr } from '../hand-over';
import { PhotoId, photoOf } from '../target';

/** How a person's words about a face become settings: help("faces"). */
export const FACE_WORDS = [
  'Faces: photo.getScene({ photoId? }) → { faces: [{ face, box }] }, then photo.reshapeFace({ photoId?, face, set?, by? }); do both in one run. Settings are −100–100, 0 as found; it looks natural up to about ±30.',
  'Which face: getScene lists them left to right (1 is the leftmost) and gives each one’s box (0–1), so "the one on the right" or "the child" is picked by box. With several faces and no clue, ask.',
  'How much (A): a touch / 아주 살짝 15 · a little, slightly, a bit / 조금, 살짝 25 · some / 보통 35 · a lot / 많이 50 · very / 아주 70. "More" / "더" is `by` the same again; "back" / "원래대로" sets 0.',
  'Words → settings (A as above, default "a little"):',
  '  slimmer or smaller face / 얼굴 작게·갸름하게: width −A, jawline −0.8A (the face; say so, and offer head if they meant the whole head)',
  '  smaller head / 소두 / 머리 작게: head −A',
  '  V line / 턱선 / sharper jaw: jawline −A',
  '  longer chin / 턱 길게: chin +A; shorter chin: chin −A',
  '  bigger eyes / 눈 크게: eyeSize +A; smaller eyes: eyeSize −A',
  '  eyes more open / 눈 또렷하게: eyeHeight +A; longer eyes / 눈 길게·앞트임·뒤트임: eyeWidth +A; outer corners up / 눈꼬리 올리게: eyeTilt +A, down: −A',
  '  one eye only (uneven eyes / 짝눈): eyeSize, eyeHeight, eyeWidth, eyeTilt are both eyes, or the left one of the picture once rightEyeSize, rightEyeHeight, rightEyeWidth or rightEyeTilt is set',
  '  eyes farther apart: eyeDistance +0.6A; closer: eyeDistance −0.6A',
  '  narrower nose / 콧볼 축소·코 오똑하게: noseWidth −A; shorter nose / 코 짧게: noseHeight −A; longer: +A',
  '  smile / 웃게 / 입꼬리: smile +A; wider mouth: mouthWidth +A; smaller mouth / 입 작게: mouthWidth −A',
  '  fuller lips / 입술 도톰하게: mouthHeight +A (upperLip, lowerLip for one); thinner: −A',
  '  taller forehead / 이마 넓게: forehead +A; lower forehead: forehead −A',
  'Example, "the person on the right, a little slimmer": const { faces } = await photo.getScene({}); const right = faces.at(-1).face; return photo.reshapeFace({ face: right, set: { width: -25, jawline: -20 } });',
  'Skin / 피부 보정·잡티·피부 톤 (smooth skin, blemishes, redness, even tone): skin 0–100 (0 off); it evens tone and blemishes on the face’s skin only (not eyes, brows, lips), pores stay. Naturally / 자연스럽게 35 · smooth skin (no amount) / 피부 보정 50 · a lot / 많이·뽀얗게 75. texture 100 keeps every pore (as found); smoother, porcelain / 더 매끈하게·도자기 피부: texture 70; under 50 looks plastic, only if asked. Everyone: one reshapeFace per face from getScene.',
  'What is behind the person stays as it is, whoever is slimmed (set: { background: false } bends it with them).',
  'The result’s `moves` says how far the outline, eyes, nose and mouth moved (% of the face width; about 1% is subtle, 3% clear). Say what you set in the person’s words ("a little slimmer: width −25, jawline −20"); render_photo with a region on the face only if you need to look.',
].join('\n');

const Setting = (what: string, min = -100) =>
  z.number().int().min(min).max(100).optional().describe(what);

const Settings = z
  .object({
    width: Setting('Face width; below 0 slimmer.'),
    jawline: Setting('Below 0 a softer, V-shaped jaw.'),
    chin: Setting('Above 0 a longer chin.'),
    forehead: Setting('Above 0 a taller forehead.'),
    head: Setting('The whole head; below 0 smaller.'),
    eyeSize: Setting('Above 0 bigger eyes.'),
    eyeHeight: Setting('Above 0 eyes wider open.'),
    eyeWidth: Setting('Above 0 longer eyes.'),
    eyeTilt: Setting('Above 0 their outer corners up.'),
    eyeDistance: Setting('Above 0 eyes farther apart.'),
    rightEyeSize: Setting('The eye on the right alone; so the next three.'),
    rightEyeHeight: Setting('Above 0 wider open.'),
    rightEyeWidth: Setting('Above 0 longer.'),
    rightEyeTilt: Setting('Above 0 its outer corner up.'),
    noseHeight: Setting('Above 0 a longer nose.'),
    noseWidth: Setting('Below 0 a narrower nose.'),
    smile: Setting('Above 0 the mouth’s corners lifted.'),
    upperLip: Setting('Above 0 a fuller upper lip.'),
    lowerLip: Setting('Above 0 a fuller lower lip.'),
    mouthWidth: Setting('Above 0 a wider mouth.'),
    mouthHeight: Setting('Above 0 both lips fuller.'),
    skin: Setting('Smooth skin, 0–100: blemishes, redness, even tone.', 0),
    texture: Setting('Skin texture kept, 0–100 (100 as found).', 0),
  })
  .strict();

/** For a face and a body alike: what is behind someone reshaped. */
export const Background = z
  .boolean()
  .optional()
  .describe(
    'What is behind the person stays as it is (true, the default); false: it bends with them.',
  );

/** Said where someone moved and wasn't told apart from what is behind them. */
export const BENDS_WITH_THEM =
  'The person couldn’t be told apart from the background here, so what is beside them bends with them; look with render_photo.';

const SetSettings = Settings.extend({
  background: Background,
  eyesApart: z
    .boolean()
    .optional()
    .describe(
      'Each eye by itself: the eye settings are the left one’s then (rightEye… turns it on); false: both alike again.',
    ),
});

/** What there is to say, one after another; nothing when there is none. */
export const notesOf = (notes: (string | false)[]): Record<string, string> => {
  const said = notes.filter((each) => !!each).join(' ');
  return said ? { note: said } : {};
};

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** What moved, in % of the face width, the parts that did. */
const movesOf = (change: FaceChange) =>
  `${
    (['outline', 'eyes', 'nose', 'mouth'] as const)
      .filter((part) => change[part] > 0)
      .map((part) => `${part} ${change[part]}%`)
      .join(', ') || 'nothing'
  } of the face width`;

/** A face number from get_scene that isn't there, in the agent's words. */
const noFace = (face: number, problem: FlowProblem) =>
  problem.problem === 'no-face'
    ? problem.count
      ? `There is no face ${face}: ${problem.count} ${problem.count === 1 ? 'face was' : 'faces were'} found. get_scene lists them.`
      : 'No face was found in this photo.'
    : null;

export function faceTools(deps: Editing & WindowPorts): Tool[] {
  const { edit, added } = editHelpers(deps);
  return [
    tool({
      name: 'get_scene',
      title: 'Find faces and people',
      description:
        'The faces on the picture under the layers, found by a model on this device (downloaded once, a few MB): for each, its number (1 is the leftmost), its box (0–1 of the photo) and, if it has been reshaped, its face layer’s stepId and settings. Use the numbers with reshape_face. With people: true, also the people (another model, 16 MB), numbered as select_area people takes them; with bodies: true, the bodies (a pose model, 9 MB) for reshape_body.',
      scope: 'read',
      readOnly: true,
      input: z
        .object({
          photoId: PhotoId,
          people: z
            .boolean()
            .optional()
            .describe('Also the people: their numbers and boxes.'),
          bodies: z
            .boolean()
            .optional()
            .describe('Also the bodies, for reshape_body.'),
        })
        .describe('The photo.'),
      run: async ({ photoId, people, bodies }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const ports = deps.ports(context, photo.id);
        const found = orderFaces(await ports.faces());
        const persons = people ? await ports.people() : null;
        const foundBodies = bodies ? orderBodies(await ports.bodies()) : null;
        return jsonResult({
          photoId: photo.id,
          faces: found.map((face, i) => {
            const step = faceStepFor(photo.document, face);
            const shape = step ? changedSettings(faceShapeOf(step)) : {};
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
          ...(persons
            ? {
                people: persons.map(({ box }, i) => ({
                  person: i + 1,
                  box: {
                    x: round3(box.x),
                    y: round3(box.y),
                    width: round3(box.width),
                    height: round3(box.height),
                  },
                })),
              }
            : {}),
          ...(foundBodies
            ? {
                bodies: foundBodies.map((body, i) => {
                  const step = bodyStepFor(photo.document, body);
                  return {
                    body: i + 1,
                    box: {
                      x: round3(body.box.x),
                      y: round3(body.box.y),
                      width: round3(body.box.width),
                      height: round3(body.box.height),
                    },
                    ...(step
                      ? {
                          stepId: step.id,
                          settings: changedBody(bodyShapeOf(step)),
                        }
                      : {}),
                  };
                }),
              }
            : {}),
        });
      },
    }),
    tool({
      name: 'reshape_face',
      title: 'Reshape a face',
      description:
        'Slimmer or wider, a softer jaw, a longer chin, a smaller head, bigger eyes, a narrower nose, fuller lips, a smile, smoother skin: one face’s settings, in its own face layer under every other layer (text on top is not bent). `set` gives values, `by` adds to what they are. help("faces") turns words like "a little slimmer" or "smooth skin" into settings. Returns the face layer’s stepId and how far the outline, eyes, nose and mouth moved.',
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
          set: SetSettings.optional().describe('Settings to set, −100–100.'),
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
        const ready = preparedOr(
          flow,
          (problem) =>
            noFace(face, problem) ?? 'The face could not be reshaped.',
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
            const reshaped = facesMove(shape);
            return {
              ...added(after, made),
              settings: changedSettings(shape),
              ...(reshaped
                ? {
                    moves: movesOf(
                      faceChange(
                        points,
                        shape,
                        photo.frame.width,
                        photo.frame.height,
                      ),
                    ),
                  }
                : {}),
              ...notesOf([
                strong &&
                  'Past ±30 it may look unnatural; look with render_photo.',
                shape.background &&
                  reshaped &&
                  !step.values.person &&
                  BENDS_WITH_THEM,
              ]),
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
