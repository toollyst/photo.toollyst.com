import { type AreaShape, areaModelItems } from '@photo/engine';

import { msg } from '../../../shared/i18n';

/*
 * What a hand has found in the photo, and what the screen says of finding
 * it: whole sentences, as each reads in its language.
 */

export type Thing =
  | 'subject'
  | 'background'
  | 'sky'
  | 'people'
  | 'object'
  | 'color'
  /** What is called by a name. */
  | 'named'
  /** What is sharp. */
  | 'focus'
  | 'depth'
  /** What a blur by depth goes by: the same model, for another thing. */
  | 'blur-depth'
  /** The horizon of the ground a picture is put on: the same model again. */
  | 'ground'
  /** The photo's own layer that keeps its subject alone: the same model, and the same way to it. */
  | 'cut-out'
  /** What is selected, filled from round it: nothing is looked for, but its model is asked for the same way. */
  | 'erase'
  /** Whom the face tool and the body tool reshape, and who they are of: not selected either. */
  | 'faces'
  | 'bodies'
  /** The eyes a flash lit, by the faces they are in. */
  | 'eyes'
  /** The person who blinked, in their other photos. */
  | 'open-eyes'
  /** The marks on the skin of faces. */
  | 'blemishes'
  /** The dust that lay on the sensor: no model looks for it. */
  | 'dust'
  /** The text in the photo. */
  | 'words'
  /** The hair along the edge of what is selected already. */
  | 'hair';

type Words = {
  /** While a model looks. */
  finding: string;
  /** What the model is for, how large, and that the photo stays here. */
  model: string;
  /** The model came, and nothing waits for it any more. */
  ready: string;
  /** Nothing of it is there, and what else can be done. */
  none: string;
  instead?: string;
};

const SUBJECT: Words = {
  finding: msg('Finding the subject…'),
  model: msg(
    'A model finds the subject. It downloads once, {size}. The photo stays on this device.',
  ),
  ready: msg('Ready to find the subject'),
  none: msg('No subject was found'),
  instead: msg('Press a thing with Object, or draw round it.'),
};

const COLOR = msg('Finding the color…');

export const THINGS: Record<Thing, Words> = {
  subject: SUBJECT,
  background: SUBJECT,
  'cut-out': SUBJECT,
  sky: {
    finding: msg('Finding the sky…'),
    model: msg(
      'A model finds the sky. It downloads once, {size}. The photo stays on this device.',
    ),
    ready: msg('Ready to find the sky'),
    none: msg('No sky was found'),
    instead: msg('Press it with Color, or draw round it.'),
  },
  people: {
    finding: msg('Finding people…'),
    model: msg(
      'Models find people and their faces. They download once, {size}. The photo stays on this device.',
    ),
    ready: msg('Ready to find people'),
    none: msg('No person was found there'),
    instead: msg('Press them with Object, or drag a box round them.'),
  },
  object: {
    finding: msg('Finding the object…'),
    model: msg(
      'A model finds what you press. It downloads once, {size}. The photo stays on this device.',
    ),
    ready: msg('Ready to find objects'),
    none: msg('Nothing was found there'),
    instead: msg('Press on the thing itself, or drag a box round it.'),
  },
  named: {
    finding: msg('Finding it by its name…'),
    model: msg(
      'Models find things by their name, in Korean or English. They download once, {size}. The photo stays on this device.',
    ),
    ready: msg('Ready to find things by name'),
    none: msg('Nothing called that was found'),
    instead: msg('Try another word for it, or press it with Object.'),
  },
  color: {
    finding: COLOR,
    model: COLOR,
    ready: COLOR,
    none: msg('No such color is in the photo'),
  },
  focus: {
    finding: msg('Finding what is in focus…'),
    model: msg('Finding what is in focus…'),
    ready: msg('Finding what is in focus…'),
    none: msg('Nothing in the photo is that sharp'),
    instead: msg('Take in more of it, or draw round it.'),
  },
  depth: {
    finding: msg('Finding how far things are…'),
    model: msg(
      'A model finds how far things are. It downloads once, {size}. The photo stays on this device.',
    ),
    ready: msg('Ready to select by depth'),
    none: msg('Nothing is that far'),
  },
  'blur-depth': {
    finding: msg('Finding how far things are…'),
    model: msg(
      'A model finds how far things are. It downloads once, {size}. The photo stays on this device.',
    ),
    ready: msg('Ready to blur by depth'),
    none: msg('Nothing of the photo is there'),
  },
  ground: {
    finding: msg('Finding the horizon…'),
    model: msg(
      'A model finds the ground. It downloads once, {size}. The photo stays on this device.',
    ),
    ready: msg('Ready to find the horizon'),
    none: msg('No ground was found'),
    instead: msg('Drag the horizon to where it is.'),
  },
  erase: {
    finding: msg('Erasing what is selected…'),
    model: msg(
      'A model fills where things were. It downloads once, {size}. The photo stays on this device.',
    ),
    ready: msg('Ready to erase'),
    none: msg('Nothing is left of what is selected.'),
  },
  faces: {
    finding: msg('Finding faces…'),
    model: msg(
      'Models find faces, and who they are of so the background stays. They download once, {size}. The photo stays on this device.',
    ),
    ready: msg('Ready to find faces'),
    none: msg('No face was found'),
  },
  bodies: {
    finding: msg('Finding bodies…'),
    model: msg(
      'Models find bodies, and who they are of so the background stays. They download once, {size}. The photo stays on this device.',
    ),
    ready: msg('Ready to find bodies'),
    none: msg('No body was found'),
  },
  eyes: {
    finding: msg('Finding red eyes…'),
    model: msg(
      'A model finds the faces the eyes are in. It downloads once, {size}. The photo stays on this device. An eye pressed by hand needs none.',
    ),
    ready: msg('Ready to find red eyes'),
    none: msg('No face was found'),
  },
  'open-eyes': {
    finding: msg('Finding their open eyes…'),
    model: msg(
      'Models find the same person in your other photos. They download once, {size}. Your photos stay on this device.',
    ),
    ready: msg('Ready to find their open eyes'),
    none: msg('No other photo of them has their eyes open'),
  },
  blemishes: {
    finding: msg('Finding blemishes…'),
    model: msg(
      'A model finds the faces the blemishes are on. It downloads once, {size}. The photo stays on this device.',
    ),
    ready: msg('Ready to find blemishes'),
    none: msg('No face was found'),
    instead: msg('Heal other skin with Heal.'),
  },
  dust: {
    finding: msg('Finding dust…'),
    model: msg('Finding dust…'),
    ready: msg('Finding dust…'),
    none: msg('No dust stands out'),
  },
  words: {
    finding: msg('Reading the text…'),
    model: msg(
      'A model reads the text: Korean, English and numbers. It downloads once, {size}. The photo stays on this device.',
    ),
    ready: msg('Ready to read the text'),
    none: msg('There is no text in the photo'),
  },
  hair: {
    finding: msg('Finding the hair…'),
    model: msg(
      'A model finds hair, fur and veils along the edge. It downloads once, {size}. The photo stays on this device.',
    ),
    ready: msg('Ready to find hair'),
    none: msg('There is no edge to find hair along'),
  },
};

/** People are there, but not the part of them asked for. */
export const PART_MISSING = {
  none: msg('That part of them was not found'),
  instead: msg('Pick another part, or draw round it.'),
};

const KIND: Record<
  Exclude<
    Thing,
    | 'color'
    | 'focus'
    | 'erase'
    | 'faces'
    | 'bodies'
    | 'eyes'
    | 'open-eyes'
    | 'blemishes'
    | 'dust'
    | 'words'
    | 'hair'
  >,
  AreaShape['kind']
> = {
  subject: 'subject',
  background: 'subject',
  'cut-out': 'subject',
  sky: 'sky',
  people: 'people',
  object: 'object',
  named: 'named',
  depth: 'depth',
  'blur-depth': 'depth',
  ground: 'depth',
};

const ITEMS = {
  ...Object.fromEntries(
    Object.entries(KIND).map(([thing, kind]) => [
      thing,
      areaModelItems({
        parts: [{ op: 'add', shape: { kind } as AreaShape }],
        feather: 0,
        invert: false,
      }),
    ]),
  ),
  erase: ['erase'],
  faces: ['faces', 'people'],
  // The people's model reads their faces too, to tell them apart.
  bodies: ['bodies', 'people', 'faces'],
  eyes: ['faces'],
  'open-eyes': ['faces', 'identity'],
  blemishes: ['faces'],
  words: ['words'],
  hair: ['hair'],
} as Partial<Record<Thing, readonly string[]>>;

/** The items of the models that find it; none for a color. */
export const itemsOf = (thing: Thing): readonly string[] =>
  ITEMS[thing] ?? NONE;
const NONE: readonly string[] = [];
