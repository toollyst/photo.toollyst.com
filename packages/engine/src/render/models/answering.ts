import { stableStringify } from '../../core/hash';
import type { Size } from '../../core/types';
import {
  type AnswerLook,
  type KnownAnswers,
  MODEL_NOT_ASKED,
  type StepAnswer,
  slotOf,
} from './kept-answer';
import { hex } from './model-pictures';
import { modelOf } from './onnx';

/*
 * Worker only. Finding what a model said before, so it isn't asked again:
 * first what the photo's own list says still holds (`KnownAnswers.bound`:
 * the document around the step is as it was, so its pixels aren't even
 * looked at), then one the step had of these very pixels, whichever model
 * gave it, then the current model's of them. Only when none is there is
 * the model opened, and downloaded if it must be.
 *
 * What is kept is `model-pictures.ts`; which steps use what is told to the
 * window as they are drawn (`drew.ts`), which keeps the list.
 */

/** For which photo, and at which size, steps are being drawn. */
export type Answering = {
  /** Holds what its steps use. */
  photo: object;
  size: StepAnswer['size'];
  known: () => KnownAnswers | undefined;
  /** Hears each answer used. */
  used: (answer: StepAnswer) => void;
  /** The photo's step that what is drawn now is drawn alone for. */
  by?: string;
  /** What `Work.seen` is, while there is one. */
  seen?: AnswerLook;
  /**
   * No model is asked: a picture looked back at, or painted back, is made of
   * what is kept (`NOT_KEPT` when something isn't).
   */
  keptOnly?: {
    /** Hears that an enlarging was drawn without its model, nothing kept of it. */
    smoothed?: () => void;
  };
};

/** Thrown where only a model could go on, and none is to be asked (`Answering.keptOnly`): the picture can't be drawn. */
export const NOT_KEPT = new Error(MODEL_NOT_ASKED);

/** Who asks: a step as it is drawn, of a picture. */
export type Asker = {
  answers: Answering;
  step: string;
  /** What the picture it asks about is. */
  look: AnswerLook;
  /** What a mask that compares what its own layer draws looks at then. */
  own?: AnswerLook;
};

export const UNDER: AnswerLook = { saw: 'under' };
export const APART: AnswerLook = { saw: 'apart' };

/** For a photo, apart from its run: what it keeps is found, and nothing is noted. */
export const answeringOf = (photo: { known?: KnownAnswers }): Answering => ({
  photo,
  size: 'full',
  known: () => photo.known,
  used: () => {},
});

/** Who asks for a layer of a photo that isn't drawn for it (`answeringOf`). */
export const askerFor = (
  photo: { known?: KnownAnswers },
  step: string,
): Asker => ({ answers: answeringOf(photo), step, look: UNDER });

/** What is asked for no layer goes by: what is selected, and looked for to be. */
export const SELECTED = '';

/**
 * Who asks for what is selected on a photo, or looked for there: its
 * answers are found by their pixels, and told as they are used
 * (`PhotoState.told`), to be kept beside those of its layers.
 */
export const selecting = (
  photo: {
    known?: KnownAnswers;
    told?: (answer: StepAnswer) => void;
  },
  keptOnly?: Answering['keptOnly'],
): Asker => ({
  answers: {
    ...answeringOf(photo),
    used: (answer) => photo.told?.(answer),
    ...(keptOnly ? { keptOnly } : {}),
  },
  step: SELECTED,
  look: APART,
});

/** The same one, asking about something else. */
export const lookingAt = (
  asker: Asker | undefined,
  look: AnswerLook,
): Asker | undefined => asker && { ...asker, look };

/** What is asked of a model. */
export type Question = {
  /** The kind of answer: what its key begins with. */
  kind: string;
  /** The item whose model gives it; null for what the app works out itself (`named` says by which way), kept as it takes as long. */
  item: string | null;
  /** The values of the document it depends on, when any. */
  ask?: string;
  /** What of them the model is told besides the picture, short: part of the key. */
  named?: string;
  /** The size of the picture looked at. */
  on: Size;
  /** The SHA-256 of what the model is given (`pixelsHash`). */
  hash: () => Promise<string>;
  /** What the step's failure says when the device can't have the model. */
  missing: string;
};

/** Values of the document, whatever they are, as a question names them: short, and never two alike. */
export async function digestOf(values: unknown): Promise<string> {
  const text = new TextEncoder().encode(stableStringify(values));
  return hex(await crypto.subtle.digest('SHA-256', text)).slice(0, 32);
}

const slotFor = (
  { kind, ask }: Question,
  { answers, step, look }: Asker,
): Omit<StepAnswer, 'key' | 'on'> => ({
  step,
  size: answers.size,
  ask: ask ? `${kind} ${ask}` : kind,
  look,
  ...(answers.by ? { by: answers.by } : {}),
});

/**
 * The keys an answer may be kept under, the surest first; the last is what
 * the current model's goes by, there or not. Which model that is, is asked
 * without opening or downloading it.
 */
export async function* keysFor(
  question: Question,
  asker?: Asker,
): AsyncGenerator<string> {
  const { kind, item, named, on, hash, missing } = question;
  const known = asker?.answers.known();
  const bound = asker && known?.bound[slotOf(slotFor(question, asker))];
  if (bound && bound.on[0] === on.width && bound.on[1] === on.height) {
    yield bound.key;
  }
  const rest = [...(named ? [named] : []), await hash()].join('-');
  for (const key of (asker && known?.keys[asker.step]) ?? []) {
    if (key.startsWith(`${kind}-`) && key.endsWith(`-${rest}`)) yield key;
  }
  const model =
    item === null
      ? 'app'
      : await modelOf(item).catch(() => {
          throw asker?.answers.keptOnly ? NOT_KEPT : new Error(missing);
        });
  yield `${kind}-${model}-${rest}`;
}

/** Tells that the step is drawn with the answer kept under `key`. */
export function tellUsed(
  question: Question,
  key: string,
  asker: Asker | undefined,
) {
  if (!asker) return;
  const { width, height } = question.on;
  asker.answers.used({
    ...slotFor(question, asker),
    key,
    on: [width, height],
  });
}

/** How one kind's answers are kept. */
export type Keeping<T> = {
  /** The one kept under a key, `photo` holding it from now on; null when it isn't there, or can't be read. */
  read: (key: string, photo?: object) => Promise<T | null>;
  /** False when it isn't worth keeping. */
  keep: (key: string, value: T, photo?: object) => unknown;
};

/** What models are working out now, by the key it will have. */
const atWork = new Map<string, Promise<unknown>>();

/** The answer to `question`: one kept, or `ask`ed of the model now, once for all who want it, and kept. Throws `NOT_KEPT` instead of asking when none is to be asked. */
export async function answered<T>(
  question: Question,
  asker: Asker | undefined,
  { read, keep }: Keeping<T>,
  ask: () => Promise<T>,
): Promise<T> {
  const photo = asker?.answers.photo;
  let last = '';
  for await (const key of keysFor(question, asker)) {
    last = key;
    const kept = await read(key, photo);
    if (!kept) continue;
    tellUsed(question, key, asker);
    return kept;
  }
  if (asker?.answers.keptOnly) throw NOT_KEPT;
  let working = atWork.get(last) as Promise<T> | undefined;
  if (!working) {
    working = ask();
    atWork.set(last, working);
    const done = () => atWork.delete(last);
    working.then(done, done);
  }
  const value = await working;
  if (keep(last, value, photo) !== false) tellUsed(question, last, asker);
  return value;
}
