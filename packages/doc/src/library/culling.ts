import {
  type CullReading,
  EYES_CLOSED,
  type FaceReading,
  OUT_OF_FOCUS,
} from '@photo/engine';

/*
 * Lightroom's assisted culling: which photos to set aside, from what was
 * read in each (the engine's cullReading): a face whose eyes are closed,
 * or out of focus, at the faces' eyes where there are faces (the sharpest
 * face counts: the one the photo is of), else across the photo. Faces
 * too small to matter (in a crowd, far off) aren't judged. Pure; nothing
 * is flagged: the library's flags do that.
 */

/** Why a photo would be set aside. */
export type CullReason = 'eyes-closed' | 'out-of-focus';

export const CULL_REASONS: readonly CullReason[] = [
  'eyes-closed',
  'out-of-focus',
];

/** A face smaller than this share of the photo's height isn't judged. */
export const CULL_FACE = 0.08;

/** One photo's verdict. */
export type CullVerdict = {
  id: string;
  /** Empty: keep it. */
  reasons: CullReason[];
  /** Faces judged. */
  faces: number;
  /** How blurred it is where judged, σ px at the engine's CULL_SIDE; null with nothing to read. */
  blur: number | null;
};

/** Which reasons to look for: both unless turned off. */
export type CullRules = { eyes?: boolean; focus?: boolean };

/** What is wrong with one face: nothing for one too small to judge. */
export function faceReasons(
  face: FaceReading,
  { eyes = true, focus = true }: CullRules = {},
): CullReason[] {
  if (face.box.height < CULL_FACE) return [];
  const reasons: CullReason[] = [];
  if (eyes && face.open < EYES_CLOSED) reasons.push('eyes-closed');
  if (focus && face.blur !== null && face.blur > OUT_OF_FOCUS) {
    reasons.push('out-of-focus');
  }
  return reasons;
}

/** One photo's verdict from its reading. */
export function cullVerdict(
  id: string,
  reading: CullReading,
  { eyes = true, focus = true }: CullRules = {},
): CullVerdict {
  const faces = reading.faces.filter((face) => face.box.height >= CULL_FACE);
  const reasons: CullReason[] = [];
  if (eyes && faces.some((face) => face.open < EYES_CLOSED)) {
    reasons.push('eyes-closed');
  }
  const blurs = faces.flatMap((face) =>
    face.blur === null ? [] : [face.blur],
  );
  const blur = blurs.length ? Math.min(...blurs) : reading.blur;
  if (focus && blur !== null && blur > OUT_OF_FOCUS) {
    reasons.push('out-of-focus');
  }
  return { id, reasons, faces: faces.length, blur };
}

/** Every photo's verdict, in order: those to keep and those to set aside, with why. */
export function cullPhotos(
  readings: Readonly<Record<string, CullReading>>,
  rules: CullRules = {},
): { keep: string[]; reject: CullVerdict[]; verdicts: CullVerdict[] } {
  const verdicts = Object.entries(readings).map(([id, reading]) =>
    cullVerdict(id, reading, rules),
  );
  return {
    keep: verdicts.filter((v) => !v.reasons.length).map((v) => v.id),
    reject: verdicts.filter((v) => v.reasons.length),
    verdicts,
  };
}
