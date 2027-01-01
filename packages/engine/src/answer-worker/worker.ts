import { handedOver } from '../core/handed-over';
import type {
  AnswerMessage,
  AnswerRequest,
  Question,
  Questions,
} from './questions';

/*
 * The answer worker (`questions.ts`): one question, whose code alone it
 * loads.
 */

type Answers = {
  [Q in Question]: () => Promise<
    (
      asked: Questions[Q]['asked'],
    ) => Questions[Q]['answer'] | Promise<Questions[Q]['answer']>
  >;
};

const ANSWERS: Answers = {
  lean: async () => (await import('./lines')).leanIn,
  gathered: async () => (await import('./lines')).gatheredIn,
  scanned: async () => (await import('./scanned')).scannedIn,
  smallRaw: async () => (await import('./small-raw')).madeSmall,
  largeRaw: async () => (await import('./small-raw')).madeLarge,
  measure: async () => (await import('./measure')).measured,
  faces: async () => {
    const [{ livePaintGraph }, { pack }] = await Promise.all([
      import('../core/path/live-paint'),
      import('./packed'),
    ]);
    return ({ path, gap }) => pack(livePaintGraph(path, { gap }));
  },
  blemishes: async () => {
    const { faceBlemishes } = await import('../layers/face/blemishes');
    return (faces) => faces.flatMap(faceBlemishes);
  },
  dust: async () => {
    const { findDust } = await import('../retouch/dust');
    return findDust;
  },
  eyes: async () => {
    const { eyePixels } = await import('../layers/face/open-eyes');
    return ({ laid, own, theirs }) => eyePixels(laid, own, theirs);
  },
};

const scope = self as unknown as {
  postMessage(message: AnswerMessage, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<AnswerRequest>) => void) | null;
};

scope.onmessage = async ({ data: { question, asked } }) => {
  try {
    const work = (await ANSWERS[question]()) as (asked: unknown) => unknown;
    const answer = await work(asked);
    scope.postMessage({ answer }, handedOver(answer));
  } catch (error) {
    scope.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
