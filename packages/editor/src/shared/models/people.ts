import { type Person, renderEngine, splitPeople } from '@photo/engine';

/*
 * Finding people (Select People): MediaPipe's person segmentation and face
 * landmarker, run in the engine's model worker so the window never waits
 * on it, the people then told apart as a selection of them is.
 */

/**
 * The people in a picture (handed over: the caller no longer has it), left
 * to right: each one's box (0–1). The models load (and download, the first
 * time) when first asked.
 */
export async function findPeople(image: ImageBitmap): Promise<Person[]> {
  return splitPeople(await renderEngine.findPeople(image)).persons;
}
