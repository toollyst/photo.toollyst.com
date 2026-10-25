/**
 * What the app is about to do: close its window, quit, or quit and start
 * again (onto the GPU's software adapter, when the window found none).
 */
export type Closing = 'close' | 'quit' | 'restart';

/**
 * The app asks the editor before its window closes or it quits, and waits:
 * the editor writes what waits to be kept and, when closing would lose
 * something, asks the person. Only an app that owns its window has it (the
 * desktop app); a web page asks through the browser's own "Leave site?".
 */
export interface WindowClosing {
  /**
   * Who answers: true to let the window go, false to keep it. One at a
   * time; returns how to stop. Until one answers, the window just goes.
   */
  answer(asker: (closing: Closing) => Promise<boolean>): () => void;
}
