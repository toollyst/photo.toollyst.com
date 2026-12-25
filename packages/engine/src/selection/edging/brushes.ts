/*
 * What is painted on a selection's edge, as it is kept: plain values, for
 * the window too.
 */

/** Found again from the picture; added; taken away; as it was first. */
export const EDGE_BRUSHES = ['find', 'add', 'take', 'back'] as const;
export type EdgeBrush = (typeof EDGE_BRUSHES)[number];

export type EdgeStroke = {
  brush: EdgeBrush;
  /** Its width, in % of the picture's shorter side. */
  size: number;
  /** The way it went, x and y in turn, 0–1 of the picture. */
  points: number[];
};
