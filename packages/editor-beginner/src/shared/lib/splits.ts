/** Where the curve's four ranges part, in % of the tones, rising. */
export type Splits = readonly [number, number, number];

/** The least and most a split takes, and how near two may come: in one place, a range between them has no width. */
const [LEAST, MOST, APART] = [10, 90, 1];

/** How far split `index` may go beside the others. */
export function splitEnds(splits: Splits, index: number): [number, number] {
  return [
    index > 0 ? splits[index - 1] + APART : LEAST,
    index < 2 ? splits[index + 1] - APART : MOST,
  ];
}

/** `to`, or as near as its neighbors let it come. */
export function splitWithin(splits: Splits, index: number, to: number) {
  const [least, most] = splitEnds(splits, index);
  return Math.min(most, Math.max(least, Math.round(to)));
}
