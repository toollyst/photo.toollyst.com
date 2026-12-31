/**
 * The name of a picture made from `chain`: one that isn't finished yet (a
 * long layer is at work under it) by its number too, so the next is known
 * for another. The worker and the window call them the same.
 */
export const soFarName = (chain: string, soFar?: number): string =>
  soFar === undefined ? chain : `${chain}~${soFar}`;
