/** A face as the model gives it, only its outline (36 points) told: its middle and how wide it is, 0–1. */
export const ovalFace = (x: number, y: number, wide = 0.08): number[] =>
  Array.from({ length: 88 }, (_, i) => {
    const t = (Math.min(i, 35) / 36) * 2 * Math.PI;
    return [x + (Math.cos(t) * wide) / 2, y + (Math.sin(t) * wide) / 2];
  }).flat();
