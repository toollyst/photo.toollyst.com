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
  | 'forward'
  /** Two fingers turned on a trackpad, so many degrees clockwise since the last; 0 as they are lifted. */
  | `turn:${number}`
  /** An item the editor put in (`showItems`): picked, or by the key it shows. */
  | `do:${string}`
  | `key:${string}`;

/** One line of a menu the editor fills. */
export type AppMenuItem = {
  id: string;
  /** As it is read. */
  label: string;
  /** Its binding in the editor's form (`shift+mod+g`); null: none. */
  key: string | null;
  enabled: boolean;
};

/** What the editor puts in one of the app's menus: groups, a line between them. */
export type AppMenuSection = {
  menu: 'file' | 'edit' | 'layer' | 'select' | 'view';
  groups: readonly (readonly AppMenuItem[])[];
};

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
  /** Fills the menus with what can be done with the photo now, in place of what was there. */
  showItems?(sections: readonly AppMenuSection[]): void;
}

/** The menu's items that have a key. */
export type MenuItemWithKey =
  | 'open-photos'
  | 'new-canvas'
  | 'settings'
  | 'select-all'
  | 'back'
  | 'forward';
