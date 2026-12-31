import type { NamedBox, ObjectTake, PersonPart } from '../core/area/area';
import type { Size, Stroke } from '../core/types';
import type { TextBox } from '../reading/lines';
import type { Strip } from '../reading/strip';
import type { Words } from '../reading/words';
import type { NoiseJob, SampledJob, StepJob } from '../render/protocol';
import type { DepthMap } from './depth';
import type { DepthFocus, DepthSpan } from './depth-focus';
import type { DepthColors } from './depth-view';
import type { EdgeView } from './edge';
import type { PhotoNoise } from './edging/noise';
import type { NamedThing } from './named/found';
import type { ObjectAnswers, strokeAsk } from './objects';
import type { People, PeopleFound } from './people';
import type { SpreadStroke } from './spread/strokes';

/*
 * What a picture says of a place on it before anything is selected there:
 * the thing at a point, its people, its depths, its pixels. The render
 * worker answers (`render/models/answers.ts`, models and all, remembered for the
 * picture as a selection's are); an edit keeps of it what a selection has
 * to (a thing's box, a color), and the selection worker paints what a press
 * would select from it, whatever moves, without asking again.
 */

/** What is asked. */
export type AreaAsk =
  /** The thing at a point (0–1): the model's three answers. */
  | { kind: 'object'; at: { x: number; y: number }; under?: undefined }
  /** The thing under a stroke brushed over it (`strokeAsk`): its three answers too. */
  | { kind: 'object'; under: ReturnType<typeof strokeAsk>; at?: undefined }
  /** Nothing yet, but that it is looked at for things: from then on, what is at a point is told soon. */
  | { kind: 'things' }
  /** Its people, and who each of its cells is. */
  | { kind: 'people' }
  /**
   * How far each of its cells is; `scene`: of the photo itself where that
   * is what the picture shows (`render/scene.ts`), as a blur by depth asks,
   * read where its crops and turns put it. `step`: the layer it is asked
   * for, so what the photo keeps of it is found.
   */
  | { kind: 'depth'; scene?: true; step?: string }
  /** Its pixels, all of them, straight RGBA. */
  | { kind: 'pixels' }
  /** How much of it is only noise; `from`: read from another than what is looked at. */
  | { kind: 'noise'; from?: NoiseJob }
  /** The things of a name in it (`selection/named`). */
  | { kind: 'named'; words: string }
  /** The edge of the `at`th of the things of a name, for the selection of them all: found, and kept for it; `color`: whether what is in it is of that color. */
  | { kind: 'outline'; boxes: NamedBox[]; at: number; color?: string }
  /** The lines of text in it, and what they say. */
  | { kind: 'words' }
  /** A line of it, level: `high` pixels tall, at most `most` wide. */
  | { kind: 'strip'; line: TextBox; high: number; most: number }
  /** The color of the pixel at a point (0–1). */
  | { kind: 'color'; x: number; y: number };

export type AreaAnswer =
  | { kind: 'object'; answers: ObjectAnswers }
  | { kind: 'things' }
  | { kind: 'people'; found: PeopleFound; people: People }
  | { kind: 'depth'; map: DepthMap }
  | {
      kind: 'pixels';
      width: number;
      height: number;
      data: Uint8ClampedArray<ArrayBuffer>;
    }
  | { kind: 'noise'; noise: PhotoNoise }
  /** `color`: the one the words ask them in, which they aren't held to yet. */
  | { kind: 'named'; things: NamedThing[]; color: string | null }
  /** `is`: of the color asked for; true when none was. */
  | { kind: 'outline'; is: boolean }
  | ({ kind: 'words' } & Words)
  | { kind: 'strip'; strip: Strip }
  | { kind: 'color'; color: string };

/** The answer to an ask, by its kind. */
export type AnswerTo<Kind extends AreaAsk['kind']> = Extract<
  AreaAnswer,
  { kind: Kind }
>;

/** A layer's mask, a byte a pixel, to show over the photo while it is changed. */
export type MaskAnswer = Size & {
  kind: 'mask';
  data: Uint8Array<ArrayBuffer>;
};

/** What of an answer the selection worker paints from (`keepAnswer`). */
export type PaintedAnswer =
  | Extract<AreaAnswer, { kind: 'object' | 'people' | 'depth' | 'pixels' }>
  | MaskAnswer;

/** People are painted at most this many pixels long, then scaled: their model sees fewer. */
export const PEOPLE_PAINT_SIDE = 1024;

/** Bytes an answer kept takes, with what is worked out of it. */
export function answerBytes(answer: PaintedAnswer): number {
  switch (answer.kind) {
    case 'object':
      return answer.answers.masks.reduce((sum, { length }) => sum + length, 0);
    case 'depth':
      return answer.map.data.byteLength + answer.map.data.length;
    case 'people':
      return (
        answer.found.classes.byteLength +
        answer.people.labels.byteLength +
        PEOPLE_PAINT_SIDE ** 2
      );
    case 'pixels':
      return (answer.data.byteLength / 4) * 5;
    case 'mask':
      return answer.data.byteLength;
  }
}

/** What a press there would select, painted before it is: of an answer kept. */
export type Paint =
  | { kind: 'object'; take?: ObjectTake }
  | { kind: 'people'; person: number | null; parts: PersonPart[] }
  | { kind: 'depth'; near: number; far: number; feather: number }
  /** Not what a press selects: how deep all of it is, and what a blur by depth has in focus. */
  | ({ kind: 'focus'; span: DepthSpan; strokes: Stroke[] } & DepthFocus)
  /** The pixel (of the picture) a color is picked at. */
  | {
      kind: 'color';
      x: number;
      y: number;
      tolerance: number;
      contiguous: boolean;
    }
  /**
   * What a stroke rubbed over the picture selects, or takes away
   * (`selection/spread`), of its pixels: on what is selected before it,
   * `under` (a mask kept, `keepAnswer`; null, nothing) with `before` painted
   * on that. `name` says which `under` and `before` those are, `under`'s
   * first, a space after it. `rough`: as soon as it can be, on the copy it
   * is found on.
   */
  | {
      kind: 'spread';
      name: string;
      under: number | null;
      before: readonly SpreadStroke[];
      stroke: SpreadStroke;
      rough?: boolean;
    }
  /**
   * A layer's mask: a color over what it hides (`of: 'hidden'`) or over what
   * it shows, `strength` (0–1) of it; `as: 'mask'`, itself in black and white.
   * `strokes` are painted on it since.
   */
  | {
      kind: 'mask';
      as: 'cover' | 'mask';
      of: 'shown' | 'hidden';
      strength: number;
      strokes: readonly Stroke[];
      /** The pixels strokes with an auto mask look at (kept, `keepAnswer`): until they are there these cover all under them. */
      look?: number | null;
    };

/** `Paint` as it is asked of the selection worker: for the pixels of the screen. */
export type PaintJob = {
  what: Paint;
  /** The whole picture's, in its pixels. */
  size: Size;
  view: EdgeView;
  /** Any CSS color. */
  color: string;
  /** What a depth is shown in (`focus`), any CSS colors. */
  depth?: DepthColors<string>;
  /** How thick the line where it ends is, each side of it. */
  reach: number;
  /** All of a mask's paint, small, on the surface's third canvas: for what of the picture is newly on the stage. */
  under?: Size;
  /** On the canvas that shows, over what is on it: `shown` at once, as no other has to change with it. */
  over?: boolean;
};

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
