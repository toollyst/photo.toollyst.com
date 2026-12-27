const ellipse = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  count: number,
  start = -Math.PI / 2,
  round = Math.PI * 2,
) =>
  Array.from({ length: count }, (_, i) => {
    const t = start + (i / count) * round;
    return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry];
  }).flat();

/** A drawn face in 0–1 of a square image: outline, two eyes, lips, nose, brows, nostrils. */
export const FACE = [
  // Outline clockwise from the top: 36 points, the chin at 18.
  ...ellipse(0.5, 0.5, 0.15, 0.2, 36),
  ...ellipse(0.44, 0.44, 0.03, 0.012, 16, Math.PI),
  ...ellipse(0.56, 0.44, 0.03, 0.012, 16, 0),
  // Lips from the left corner round the bottom: 20 points, corners at 0 and 10.
  ...ellipse(0.5, 0.6, 0.05, 0.015, 20, Math.PI, -Math.PI * 2),
  0.5,
  0.52,
  // Brows: 10 points each, above the eyes.
  ...ellipse(0.44, 0.41, 0.035, 0.008, 10, Math.PI),
  ...ellipse(0.56, 0.41, 0.035, 0.008, 10, 0),
  // Round the nostrils: a wing, along the foot of the nose to the other, and the tip.
  ...ellipse(0.5, 0.535, 0.018, 0.008, 7, Math.PI, (-Math.PI * 7) / 6),
  0.5,
  0.52,
];
