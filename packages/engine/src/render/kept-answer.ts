/*
 * What a model answered for a photo's step, as the photo's list keeps it
 * (`doc`'s `answers.ts`) and the worker finds it again (`answering.ts`):
 * the file it is in, what was asked, and what was looked at. Said in the
 * document's words (its steps and their values), so a photo opened on
 * another device, whose pixels may be a hair off and whose model may be
 * another or none, still knows each answer for what it is.
 */

/** What a model looked at for a step (or for its mask). */
export type AnswerLook = {
  /**
   * `under`: what the step is drawn on, on its layer (a board) alone when
   * it is on one; `own`: what the step draws, or what is on the layer
   * whose own step it is, up to the step `to`; `layer`: the layer `of`,
   * drawn alone; `photo`: the photo as it shows under the step `of`, or,
   * no step said, the photo itself, under what crops and turns it;
   * `user`: what the step it was drawn for (`by`) is drawn on; `apart`:
   * none of these, so it is known by its pixels only.
   */
  saw: 'under' | 'own' | 'layer' | 'photo' | 'user' | 'apart';
  of?: string;
  to?: string;
  /** What is under the step's layer was read too. */
  through?: true;
  /** Layers that said where, besides (what a hole to fill is clipped by). */
  with?: readonly string[];
};

/** An answer the photo keeps for one of its steps. */
export type ModelAnswer = {
  /** What its file goes by (`model-pictures.ts`). */
  key: string;
  /** Of the photo at full size, or of the smaller copy a large one is previewed on. */
  size: 'full' | 'copy';
  /** The kind of answer, and the values of the document it depends on. */
  ask: string;
  /** The size of the picture looked at. */
  on: readonly [width: number, height: number];
  look: AnswerLook;
  /** The step of the photo it was drawn alone for: a clip, an instance's original. */
  by?: string;
  /** The step of the photo whose picture needed it, when that is another's (`drew.ts`). */
  for?: string;
};

/** With the step it is for: the one that was drawn. */
export type StepAnswer = ModelAnswer & { step: string };

/** The place an answer takes: the same step asking the same of the same. */
export const slotOf = ({
  step,
  size,
  ask,
  look,
  by = '',
}: Pick<StepAnswer, 'step' | 'size' | 'ask' | 'look' | 'by'>): string => {
  const { saw, of = '', to = '', through, with: also = [] } = look;
  return JSON.stringify([step, size, ask, saw, of, to, !!through, also, by]);
};

/** What a photo knows as it is drawn of answers it had before. */
export type KnownAnswers = {
  /** Those that still hold for what is asked, whatever its pixels: by `slotOf`. */
  bound: Readonly<Record<string, Pick<ModelAnswer, 'key' | 'on'>>>;
  /** Every one a step had, by its id: they are its own by their pixels, whichever model gave them. */
  keys: Readonly<Record<string, readonly string[]>>;
};

/** What a picture made of kept answers alone fails with when one it needs isn't kept: only a model could draw it. */
export const MODEL_NOT_ASKED = 'What a model drew of it isn’t kept.';
