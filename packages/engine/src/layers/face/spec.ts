import { prop } from '../../schema';
import { defineLayer } from '../define';
import { FACE_POINT_COUNT } from './points';

const amount = (label: string, hint: string) =>
  prop.number({ label, hint, default: 0, min: -100, max: 100, slider: true });

/**
 * Reshapes one face (slimmer or wider, a softer jaw, a longer chin, bigger
 * eyes, a smile) and smooths its skin. The face's points come from a face
 * landmark model when the layer is made and are kept in `points` (0–1 of
 * the image), so the layer draws the same anywhere, with or without the
 * model. Each shape setting is −100–100; it looks natural up to about ±30.
 * Smoothing (0–100) evens out the skin's tone where the points say it is
 * skin (not the eyes, brows, lips or nostrils), and `texture` says how much
 * of its fine texture stays.
 */
export const face = defineLayer({
  kind: 'face',
  label: 'Face',
  description:
    'Reshapes one face (its width, jawline, chin, forehead, head size, eyes and mouth) and smooths its skin. The face is found on the device.',
  role: 'pixel',
  keepsScene: true,
  props: {
    points: prop.landmarks({
      label: 'Face points',
      default: [],
      count: FACE_POINT_COUNT,
    }),
    width: amount('Face width', 'Below 0 makes the face slimmer.'),
    jawline: amount('Jawline', 'Below 0 softens the jaw toward a V shape.'),
    chin: amount('Chin', 'Above 0 makes the chin longer.'),
    forehead: amount('Forehead', 'Above 0 makes the forehead taller.'),
    head: amount('Head size', 'Below 0 makes the whole head smaller.'),
    eyeSize: amount('Eye size', 'Above 0 makes the eyes bigger.'),
    eyeDistance: amount('Eye distance', 'Above 0 sets the eyes farther apart.'),
    smile: amount('Smile', 'Above 0 lifts the corners of the mouth.'),
    mouthWidth: amount('Mouth width', 'Above 0 makes the mouth wider.'),
    skin: prop.number({
      label: 'Smooth skin',
      hint: 'Evens out blemishes, redness and blotches on the skin, keeping its texture.',
      default: 0,
      min: 0,
      max: 100,
      slider: true,
    }),
    texture: prop.number({
      label: 'Skin texture',
      hint: 'How much of the fine texture, like pores, stays when the skin is smoothed. Below 100 is softer.',
      default: 100,
      min: 0,
      max: 100,
      slider: true,
    }),
  },
});
