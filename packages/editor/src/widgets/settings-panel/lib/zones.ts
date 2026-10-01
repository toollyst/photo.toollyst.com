import { type Photo, type Step, zoneSpans } from '../../../entities/photo';

/** The photo's canvas or export steps, with where each is in its steps. */
export function zoneSteps(
  photo: Photo,
  zone: 'canvas' | 'export',
): { step: Step; index: number }[] {
  const [from, to] = zoneSpans(photo)[zone];
  return photo.steps
    .slice(from, to)
    .map((step, i) => ({ step, index: from + i }));
}
