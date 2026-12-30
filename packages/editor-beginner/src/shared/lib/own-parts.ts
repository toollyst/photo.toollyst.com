import type { Step } from '@photo/doc';
import type { Photo } from '@photo/editor';
import type { ComponentType } from 'react';

/**
 * What one kind of thing (a text, a shape, paint, a layer) shows first in
 * the column, over the form every layer has: the quick picks people reach
 * for. The settings it shows itself the form leaves out (`omit`), so each
 * is there once. The first registered part that takes the thing is shown.
 */
export type OwnPart = {
  id: string;
  /** A heading over it, in English (`msg('What is on it')`), where it isn't plain. */
  name?: string;
  when: (step: Step, photo: Photo) => boolean;
  Part: ComponentType<{ photo: Photo; step: Step }>;
  omit?: readonly string[] | ((step: Step) => readonly string[]);
  /** The ids of the controls of what it shows itself, by setting: to go to one by its name. */
  controls?: Readonly<Record<string, string>>;
};

let registered: readonly OwnPart[] = [];

/** Sets the parts, in the order they are asked. */
export function registerOwnParts(parts: readonly OwnPart[]) {
  registered = parts;
}

export const ownParts = (): readonly OwnPart[] => registered;

/** What the form leaves out of a thing, for what its part shows. */
export const omittedOf = (step: Step, part: OwnPart | undefined) =>
  typeof part?.omit === 'function' ? part.omit(step) : part?.omit;

export const ownPartFor = (step: Step, photo: Photo): OwnPart | undefined =>
  registered.find((part) => part.when(step, photo));
