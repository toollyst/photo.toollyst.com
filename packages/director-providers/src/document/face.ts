// Faces as tools: what faces a photo has (a model on the device finds them,
// in the window), and reshaping one or smoothing its skin. The edit goes to
// the window as every other edit does. How words like "a little slimmer" or
// "피부 보정" become settings is help("faces") (FACE_WORDS), read only when
// needed.

import {
  type JsonObject,
  jsonResult,
  type Tool,
  type ToolContext,
  type ToolResult,
  tool,
} from '@photo/director';
import { type FaceChange, faceChange } from '@photo/engine';
import {
  changedSettings,
  FACE_SETTINGS,
  type FlowProblem,
  faceFlow,
  faceShapeOf,
  faceStepFor,
  type IdPhotoMade,
  idPhotoFlow,
  orderFaces,
} from '@photo/engine-director';
import {
  ID_PHOTO_SPECS,
  type IdPhotoSpec,
  idPhotoSpec,
} from '@photo/engine-tools';
import { z } from 'zod';

import type { Editing, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { PhotoId, photoOf } from './target';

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
  '  eyes farther apart: eyeDistance +0.6A; closer: eyeDistance −0.6A',
  '  smile / 웃게 / 입꼬리: smile +A; wider mouth: mouthWidth +A; smaller mouth / 입 작게: mouthWidth −A',
  '  taller forehead / 이마 넓게: forehead +A; lower forehead: forehead −A',
  'Example, "the person on the right, a little slimmer": const { faces } = await photo.getScene({}); const right = faces.at(-1).face; return photo.reshapeFace({ face: right, set: { width: -25, jawline: -20 } });',
  'Skin / 피부 보정·잡티·피부 톤 (smooth skin, blemishes, redness, even tone): skin 0–100 (0 off); it evens tone and blemishes on the face’s skin only (not eyes, brows, lips), pores stay. Naturally / 자연스럽게 35 · smooth skin (no amount) / 피부 보정 50 · a lot / 많이·뽀얗게 75. texture 100 keeps every pore (as found); smoother, porcelain / 더 매끈하게·도자기 피부: texture 70; under 50 looks plastic, only if asked. Everyone: one reshapeFace per face from getScene.',
  'The result’s `moves` says how far the outline, eyes and mouth moved (% of the face width; about 1% is subtle, 3% clear). Say what you set in the person’s words ("a little slimmer: width −25, jawline −20"); render_photo with a region on the face only if you need to look.',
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
    eyeDistance: Setting('Above 0 eyes farther apart.'),
    smile: Setting('Above 0 the mouth’s corners lifted.'),
    mouthWidth: Setting('Above 0 a wider mouth.'),
    skin: Setting('Smooth skin, 0–100: blemishes, redness, even tone.', 0),
    texture: Setting('Skin texture kept, 0–100 (100 as found).', 0),
  })
  .strict();

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** What moved, in % of the face width, the parts that did. */
const movesOf = (change: FaceChange) =>
  `${
    (['outline', 'eyes', 'mouth'] as const)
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

/** A length on the print in the rules' unit: "33.9 mm", "1.19 in". */
const printed = (value: number, spec: IdPhotoSpec) =>
  `${value.toFixed(spec.unit === 'in' ? 2 : 1)} ${spec.unit}`;

/** What an ID photo came out as, against its rules. */
function idPhotoReport(
  spec: IdPhotoSpec,
  { fit, backgroundId }: IdPhotoMade,
  maxKB: number,
): JsonObject {
  const shown = (value: number) => Number(printed(value, spec).split(' ')[0]);
  const [least, most] = spec.head ?? [0, 0];
  const color = spec.background ?? '#ffffff';
  return {
    spec: `${spec.label} · ${spec.pixels.width}×${spec.pixels.height} px JPEG`,
    head: {
      size: printed(fit.head, spec),
      rule: spec.head
        ? `${least}–${most} ${spec.unit}, chin to crown`
        : 'none set',
      ...(spec.head
        ? { ok: shown(fit.head) >= least && shown(fit.head) <= most }
        : {}),
    },
    above: printed(fit.above, spec),
    centred: Math.abs(fit.offCentre) < (spec.unit === 'in' ? 0.02 : 0.5),
    ...(fit.short.length
      ? {
          short: fit.short,
          note: 'The photo ran out on those sides: the head is off its place there. A photo with more room around the head fixes it.',
        }
      : {}),
    background: backgroundId
      ? `replaced with ${color} (cutout model, ${backgroundId})`
      : spec.noEdits
        ? `kept as taken: these rules ask for ${color} and reject a background removed by editing (background: true replaces it anyway)`
        : 'kept as taken',
    ...(maxKB ? { limitKB: maxKB } : {}),
    estimate:
      'The crown (top of the head without hair) is estimated from the face; look with render_photo.',
  };
}

/** The finished file's size, when the change is applied (a proposal isn't exported). */
async function fileReport(
  context: ToolContext,
  photoId: string,
  maxKB: number,
): Promise<JsonObject> {
  const exported = await context.call('export', {
    photoId,
    saveFor: 'original',
    format: null,
  });
  const text = exported.content.find((part) => part.type === 'text');
  if (exported.isError || !text || text.type !== 'text') return {};
  const { bytes } = JSON.parse(text.text) as { bytes: number };
  // Decimal KB, as the encoder fits a limit.
  const kb = Math.round(bytes / 100) / 10;
  return { file: { kb, ...(maxKB ? { ok: bytes <= maxKB * 1000 } : {}) } };
}

/** The result of an edit with more said in it. */
const withMore = (result: ToolResult, more: JsonObject): ToolResult =>
  result.structuredContent
    ? jsonResult(
        { ...result.structuredContent, ...more },
        result._meta ? { _meta: result._meta } : {},
      )
    : result;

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
        });
      },
    }),
    tool({
      name: 'reshape_face',
      title: 'Reshape a face',
      description:
        'Slimmer or wider, a softer jaw, a longer chin, a smaller head, bigger eyes, a smile, smoother skin: one face’s settings, in its own face layer under every other layer (text on top is not bent). `set` gives values, `by` adds to what they are. help("faces") turns words like "a little slimmer" or "smooth skin" into settings. Returns the face layer’s stepId and how far the outline, eyes and mouth moved.',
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
            const reshaped = FACE_SETTINGS.some((key) => shape[key]);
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
    tool({
      name: 'id_photo',
      title: 'ID photo',
      description:
        'A passport or ID photo from a portrait in one call: the crop placed from the face so the head has the rules’ height, centred; the rules’ pixels as JPEG; the background replaced (cutout model) unless the rules reject an edited one; under maxKB. Returns the head size against the rules, the background, and the file’s KB once applied.',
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
          spec: z
            .enum(
              ID_PHOTO_SPECS.map((spec) => spec.id) as [string, ...string[]],
            )
            .describe(
              ID_PHOTO_SPECS.map((spec) => `${spec.id}: ${spec.label}`).join(
                '; ',
              ),
            ),
          maxKB: z
            .number()
            .int()
            .min(0)
            .max(5000)
            .nullable()
            .optional()
            .describe(
              'The file limit of an online form in KB; null for the rules’ own (Korea passport 500), 0 for none.',
            ),
          background: z
            .boolean()
            .nullable()
            .optional()
            .describe(
              'true replaces it with the rules’ colour, false keeps it; null replaces it unless the rules reject an edited background.',
            ),
        })
        .describe('The photo, the face and the rules.'),
      run: async ({ photoId, face, spec, maxKB, background }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const rules = idPhotoSpec(spec);
        const limit = maxKB ?? rules.maxKB ?? 0;
        const flow = await idPhotoFlow(
          { face, spec, maxKB: limit, background: background ?? null },
          {
            document: photo.document,
            size: { width: photo.width, height: photo.height },
          },
          deps.ports(context, photo.id),
        );
        const ready = preparedOr(
          flow,
          (problem) =>
            noFace(face, problem) ??
            'Other crops, resizes or turns are on, and the ID photo crops the photo as opened: hide or remove them first (get_photo lists them).',
        );
        const result = await edit(
          context,
          photo.id,
          ready.make,
          (_after, made) => idPhotoReport(rules, made.result, limit),
        );
        const done = result.structuredContent;
        if (!done?.changed || done.proposed) {
          return done?.proposed
            ? withMore(result, {
                file: 'measured once the person accepts: export then',
              })
            : result;
        }
        return withMore(result, await fileReport(context, photo.id, limit));
      },
    }),
  ];
}
