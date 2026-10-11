/** What an app's own menu can ask the editor to do. */
export type AppCommand =
  | 'new-canvas'
  /** Saves the photo on screen as an SVG file. */
  | 'export-svg'
  /** Lab: saves the photo on screen as a sample, with how it was made. */
  | 'save-as-sample'
  /** Opens the feedback form. */
  | 'feedback'
  /** Opens Settings. */
  | 'settings';

/**
 * The app's menu bar (the desktop app's app, File and Help menus): it asks the editor to
 * do something. A web page has no menu of its own.
 */
export interface AppMenu {
  listen(listener: (command: AppCommand) => void): () => void;
}
