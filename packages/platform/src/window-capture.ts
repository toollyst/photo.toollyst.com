/** A picture of the app's own window. */
export type WindowPicture = {
  data: Uint8Array;
  /** image/jpeg or image/png */
  type: string;
  width: number;
  height: number;
};

/**
 * Takes a picture of the app's window as the person sees it, for an agent
 * that looks. Only an app that owns its window has it (the desktop app); a
 * web page cannot take one.
 */
export interface WindowCapture {
  /** Scaled so the longer side is at most `longestSide`. */
  capture(longestSide: number): Promise<WindowPicture>;
}
