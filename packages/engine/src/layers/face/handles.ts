import type { ShapeHandle } from '../handles';
import { type FaceMeasures, type FaceShape, measureFace } from './map';
import { CHIN, faceParts, MOUTH_CORNERS, type Point } from './points';

/*
 * The places on a face a hand drags it by, each where what it changes is:
 * the cheeks, the jaw, the chin, the lids and corners of the eyes, the wings
 * of the nose, the lips. Pure.
 */

export type FaceKey = Exclude<keyof FaceShape, 'eyesApart'>;
export type FacePart = 'face' | 'eyes' | 'nose' | 'mouth';
export type FaceHandle = ShapeHandle<FaceKey> & { part: FacePart };

const flip = ({ x, y }: Point): Point => ({ x: -x, y: -y });

/** The point of the outline as far down the face, on one side of it. */
function outlineAt(
  oval: readonly Point[],
  { at, u, v, b }: FaceMeasures,
  down: number,
  side: 1 | -1,
): Point {
  let [best, off] = [oval[0], Number.POSITIVE_INFINITY];
  for (const p of oval) {
    const x = (p.x - at.x) * u.x + (p.y - at.y) * u.y;
    const y = (p.x - at.x) * v.x + (p.y - at.y) * v.y;
    if (x * side <= 0) continue;
    const by = Math.abs(y / b - down);
    if (by < off) [best, off] = [p, by];
  }
  return best;
}

/**
 * The places on a face, on a picture `width` × `height`, the ones a hand
 * wants first before the others. `right`: the eye on the picture's right has
 * settings of its own. Empty where there is no face.
 */
export function faceHandles(
  points: readonly number[],
  width: number,
  height: number,
  right = false,
): { face: FaceMeasures; handles: FaceHandle[] } | null {
  const parts = faceParts(points, width, height);
  if (!parts) return null;
  const face = measureFace(parts);
  const { u, v, b, eyes, nose, mouth } = face;
  const { oval, lips, nostrils } = parts;
  const up = flip(v);
  const outward = (side: 1 | -1) => (side > 0 ? u : flip(u));
  // The corner the mouth's own axis begins with is the picture's left one, or was before a mirror.
  const corners = MOUTH_CORNERS.map((i) => lips[i]).sort(
    (p, q) => p.x * u.x + p.y * u.y - q.x * u.x - q.y * u.y,
  );
  const SIDES = [1, -1] as const;
  const handles: FaceHandle[] = [
    ...SIDES.map(
      (side): FaceHandle => ({
        id: `cheek-${side > 0 ? 'right' : 'left'}`,
        part: 'face',
        at: outlineAt(oval, face, 0.05, side),
        drags: [{ key: 'width', along: outward(side) }],
      }),
    ),
    {
      id: 'chin',
      part: 'face',
      at: oval[CHIN],
      drags: [{ key: 'chin', along: v }],
    },
    ...SIDES.map(
      (side): FaceHandle => ({
        id: `jaw-${side > 0 ? 'right' : 'left'}`,
        part: 'face',
        at: outlineAt(oval, face, 0.66, side),
        drags: [{ key: 'jawline', along: outward(side) }],
      }),
    ),
    {
      id: 'forehead',
      part: 'face',
      at: oval[0],
      drags: [{ key: 'forehead', along: up }],
    },
    {
      id: 'head',
      part: 'face',
      // Past the hair.
      at: { x: face.at.x - v.x * 1.4 * b, y: face.at.y - v.y * 1.4 * b },
      drags: [{ key: 'head', along: up }],
    },
    ...corners.map(
      (at, i): FaceHandle => ({
        id: `mouth-${i ? 'right' : 'left'}`,
        part: 'mouth',
        at,
        drags: [
          { key: 'mouthWidth', along: i ? mouth.u : flip(mouth.u) },
          { key: 'smile', along: flip(mouth.v) },
        ],
      }),
    ),
    ...eyes.flatMap((eye, i): FaceHandle[] => {
      const own = i === 1 && right;
      const id = i ? 'right' : 'left';
      const lid = (down: number) => ({
        x: eye.at.x + eye.v.x * eye.half.y * down,
        y: eye.at.y + eye.v.y * eye.half.y * down,
      });
      const corner = (out: number) => ({
        x: eye.at.x + eye.u.x * eye.half.x * out,
        y: eye.at.y + eye.u.y * eye.half.x * out,
      });
      return [
        {
          id: `eye-${id}-size`,
          part: 'eyes',
          at: lid(1),
          drags: [{ key: own ? 'rightEyeSize' : 'eyeSize', along: eye.v }],
        },
        {
          id: `eye-${id}-corner`,
          part: 'eyes',
          at: corner(1),
          drags: [
            { key: own ? 'rightEyeWidth' : 'eyeWidth', along: eye.u },
            { key: own ? 'rightEyeTilt' : 'eyeTilt', along: flip(eye.v) },
          ],
        },
        {
          id: `eye-${id}-height`,
          part: 'eyes',
          at: lid(-1),
          drags: [
            { key: own ? 'rightEyeHeight' : 'eyeHeight', along: flip(eye.v) },
          ],
        },
        {
          id: `eye-${id}-distance`,
          part: 'eyes',
          at: corner(-1),
          drags: [{ key: 'eyeDistance', along: eye.u }],
        },
      ];
    }),
    ...[nostrils[6], nostrils[0]].map(
      (at, i): FaceHandle => ({
        id: `nose-${i ? 'left' : 'right'}`,
        part: 'nose',
        at,
        drags: [
          {
            key: 'noseWidth',
            along:
              (at.x - nose.at.x) * nose.u.x + (at.y - nose.at.y) * nose.u.y > 0
                ? nose.u
                : flip(nose.u),
          },
        ],
      }),
    ),
    {
      id: 'nose-length',
      part: 'nose',
      at: nostrils[3],
      drags: [{ key: 'noseHeight', along: nose.v }],
    },
    {
      id: 'lip-lower',
      part: 'mouth',
      at: lips[5],
      drags: [{ key: 'lowerLip', along: mouth.v }],
    },
    {
      id: 'lip-upper',
      part: 'mouth',
      at: lips[15],
      drags: [{ key: 'upperLip', along: flip(mouth.v) }],
    },
  ];
  return { face, handles };
}
