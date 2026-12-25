import { msg } from '@photo/editor';
import type { PersonPart } from '@photo/engine';

/** What the parts of a person are called. */
export const PART_NAMES: Record<PersonPart, string> = {
  person: msg('Whole person'),
  'face-skin': msg('Face skin'),
  'body-skin': msg('Body skin'),
  hair: msg('Hair'),
  clothes: msg('Clothes'),
  eyebrows: msg('Eyebrows'),
  sclera: msg('Eye whites'),
  iris: msg('Irises'),
  lips: msg('Lips'),
  teeth: msg('Teeth'),
};
