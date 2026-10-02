/** What an app's own menu can ask the editor to do. */
export type AppCommand = 'new-canvas';

/**
 * The app's menu bar (the desktop app's File menu): it asks the editor to
 * do something. A web page has no menu of its own.
 */
export interface AppMenu {
  listen(listener: (command: AppCommand) => void): () => void;
}
