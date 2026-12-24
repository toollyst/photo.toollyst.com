/** What an app's own menu can ask the editor to do. */
export type AppCommand =
  | 'new-canvas'
  /** Saves the photo on screen as an SVG file. */
  | 'export-svg'
  /** Opens the feedback form. */
  | 'feedback'
  /** Opens Settings. */
  | 'settings'
  /** Selects the text of the field the keyboard is in, else the whole photo. */
  | 'select-all'
  /** Back and Forward through what the studio showed (Home, photos). */
  | 'back'
  | 'forward';

/**
 * The app's menu bar (the desktop app's app, File and Help menus): it asks the editor to
 * do something. A web page has no menu of its own.
 */
export interface AppMenu {
  listen(listener: (command: AppCommand) => void): () => void;
  /**
   * The keys its items show and answer, from the person's keymap: a binding
   * in the editor's form (`mod+o`, `shift+mod+n`), or null for no key. An
   * item left out keeps its key.
   */
  showKeys?(keys: Partial<Record<MenuItemWithKey, string | null>>): void;
}

/** The menu's items that have a key. */
export type MenuItemWithKey =
  | 'open-photos'
  | 'new-canvas'
  | 'settings'
  | 'select-all'
  | 'back'
  | 'forward';
