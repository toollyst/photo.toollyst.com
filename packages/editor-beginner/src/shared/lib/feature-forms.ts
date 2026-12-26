import type { FeatureId, FeatureInput, Photo } from '@photo/editor';
import type { ComponentType } from 'react';

/**
 * The screen of a feature that asks for something before it does its work:
 * shown in place of the values, with Back and Apply. The photo stays as it
 * is until Apply, which is one undo. Registering it is what turns the
 * feature on: from then on it is in the lists.
 */
export type FeatureForm<
  Id extends FeatureId = FeatureId,
  Value = NonNullable<FeatureInput<Id>>,
> = {
  id: Id;
  /** What it asks for, as it stands when the form opens. */
  start: (photo: Photo) => Value;
  Form: ComponentType<{
    photo: Photo;
    value: Value;
    onChange: (value: Value) => void;
  }>;
  /**
   * What Apply does, where it isn't running the feature with what was asked
   * for; whether it did, which it says for itself.
   */
  run?: (photo: Photo, value: Value) => Promise<boolean>;
};

/** One that keeps a list (the layer comps, the keywords): each thing done in it is done at once. */
export type FeatureScreen = {
  id: FeatureId;
  Screen: ComponentType<{ photo: Photo }>;
};

type Registered = FeatureForm | FeatureScreen;

let registered: readonly Registered[] = [];

/** One feature's form, its input known by its id; one that asks for something else says what Apply does (`run`). */
export const featureForm = <
  Id extends FeatureId,
  Value = NonNullable<FeatureInput<Id>>,
>(
  form: FeatureForm<Id, Value>,
): Registered => form as unknown as FeatureForm;

/** Sets the forms and screens the features have. */
export function registerFeatureForms(forms: readonly Registered[]) {
  registered = forms;
}

export const featureFormOf = (id: string): Registered | undefined =>
  registered.find((form) => form.id === id);

/** Those there are. */
export const featureForms = () => registered;
