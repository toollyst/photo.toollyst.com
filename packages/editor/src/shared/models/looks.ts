import { renderEngine } from '@photo/engine';

import { provideModelsToEngine } from './keep';

/*
 * What photos show and what words say (the `looks` item's model, run in
 * the engine's model worker), to find photos by words.
 */

export const LOOKS_ITEM = 'looks';

/** What pictures show (handed over), each one's numbers after another's. */
export const lookAt = (images: ImageBitmap[]): Promise<Int8Array> => {
  // Home asks before any photo is open.
  provideModelsToEngine();
  return renderEngine.lookAt(images);
};

/** What words say, in any language. */
export const readWords = (words: string): Promise<Float32Array> => {
  provideModelsToEngine();
  return renderEngine.readWords(words);
};
