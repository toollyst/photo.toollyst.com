/**
 * A row of the keymap (Settings › Keys): what a key does and its bindings
 * by default (`mod+j`, `shift+mod+g`, `[`; see `lib/binding.ts`). With an
 * `id` it is a command the person can bind to other keys, and a handler
 * asks the keymap for it (`keyCommand`); without one it is fixed, a gesture
 * on what is selected (the arrows), shown and never taken by another.
 */
export type KeyRow = {
  /** The command's id (`layer.duplicate`); none for a fixed row. */
  id?: string;
  /** What it does, in English (`msg('Duplicate')`). */
  what: string;
  /** Its bindings by default; none when it waits for the person to give one. */
  keys: readonly string[];
  /**
   * Where it answers, when not over a photo: `library`, Home's photos;
   * `look`, those looked at large, where the library's marks answer too. A
   * key is one command's in each place: `p` picks a photo there and is a
   * tool's in the editor.
   */
  place?: KeyPlace;
};

/** A place with keys of its own. */
export type KeyPlace = 'library' | 'look';

/** A command: a row with an id. */
export type KeyCommand = KeyRow & { id: string };

/** Keys of one kind (Tools, View, Layers …), in English names. */
export type KeyGroup = { name: string; keys: readonly KeyRow[] };
