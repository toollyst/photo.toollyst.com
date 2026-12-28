// The window printed through the system's dialog, on paper of the size its
// pages are: Electron takes A4 when it isn't told
// (https://github.com/electron/electron/issues/49374), and margins of its own.
import type { WebContents } from 'electron';

/** A point (1/72 inch) in microns, which Electron counts paper in. */
const POINT = 25_400 / 72;

/** Resolves with whether it was printed: false when the person canceled, or why the system couldn't. */
export function printWindow(
  contents: WebContents,
  paper: { width: number; height: number },
): Promise<boolean | string> {
  const width = Math.round(Number(paper.width) * POINT);
  const height = Math.round(Number(paper.height) * POINT);
  // Electron takes no paper under this (353 microns), nor what is no size.
  if (!(width > 353 && height > 353)) throw new Error('No paper of that size.');
  const landscape = width > height;
  return new Promise((resolve) => {
    contents.print(
      {
        silent: false,
        printBackground: true,
        // Paper is named upright; which way it lies is said apart.
        pageSize: landscape
          ? { width: height, height: width }
          : { width, height },
        landscape,
        margins: { marginType: 'none' },
      },
      (printed, why) => {
        if (printed) resolve(true);
        else if (/cancel/i.test(why)) resolve(false);
        else resolve(why || 'The system could not print.');
      },
    );
  });
}
