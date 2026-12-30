import type { BlemishFace, FaceBlemish } from '../layers/face/blemishes';

/*
 * Messages of the blemish worker: the thread the marks on the faces of a
 * picture are looked for on, about half a second a face, apart from the
 * window and from the render worker. The window starts it for one picture
 * and ends it with the answer.
 */

export type BlemishRequest = { faces: readonly BlemishFace[] };

export type BlemishMessage = { found: FaceBlemish[] } | { error: string };
