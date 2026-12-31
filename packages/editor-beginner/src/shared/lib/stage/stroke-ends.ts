import type { XY } from './drag-on-stage';

/*
 * Where the last stroke of a brush ended on a photo: ⇧ held as the next is
 * pressed, it goes on from there, straight.
 */

const ends = new Map<string, XY>();
const keyOf = (tool: string, photoId: string) => `${tool} ${photoId}`;

export const strokeEnd = (tool: string, photoId: string) =>
  ends.get(keyOf(tool, photoId)) ?? null;

export const strokeEnded = (tool: string, photoId: string, at: XY) => {
  ends.set(keyOf(tool, photoId), at);
};
