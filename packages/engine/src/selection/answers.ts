import type { SampledJob, StepJob } from '../render/protocol';
import type { DepthMap } from './depth';
import type { ObjectAnswers } from './objects';
import type { People, PeopleFound } from './people';

/*
 * What a picture says of a place on it before anything is selected there:
 * the thing at a point, its people, its depths, its pixels. The render
 * worker answers (`render/answers.ts`, models and all, remembered for the
 * picture as a selection's are); an edit keeps of it what a selection has
 * to (a thing's box, a color), and the selection worker paints what a press
 * would select from it, whatever moves, without asking again.
 */

/** What is asked. */
export type AreaAsk =
  /** The thing at a point (0–1): the model's three answers. */
  | { kind: 'object'; at: { x: number; y: number } }
  /** Its people, and who each of its cells is. */
  | { kind: 'people' }
  /** How far each of its cells is. */
  | { kind: 'depth' }
  /** Its pixels, all of them, straight RGBA. */
  | { kind: 'pixels' }
  /** The color of the pixel at a point (0–1). */
  | { kind: 'color'; x: number; y: number };

export type AreaAnswer =
  | { kind: 'object'; answers: ObjectAnswers }
  | { kind: 'people'; found: PeopleFound; people: People }
  | { kind: 'depth'; map: DepthMap }
  | {
      kind: 'pixels';
      width: number;
      height: number;
      data: Uint8ClampedArray<ArrayBuffer>;
    }
  | { kind: 'color'; color: string };

/** The answer to an ask, by its kind. */
export type AnswerTo<Kind extends AreaAsk['kind']> = Extract<
  AreaAnswer,
  { kind: Kind }
>;

/**
 * An ask of a picture as the worker takes it: what it looks at, as a
 * shape's (`SampledJob`; nothing said, all that shows), and the steps that
 * make what shows.
 */
export type AnswerJob = {
  ask: AreaAsk;
  look: SampledJob;
  shown: StepJob[];
};
