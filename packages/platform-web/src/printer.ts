import type { Printer } from '@photo/platform';

/** The browser's print dialog; undefined where there is none (iPhone apps' web views). The paper is the page's own `@page` to say. */
export function createWebPrinter(): Printer | undefined {
  if (typeof window === 'undefined' || typeof window.print !== 'function') {
    return undefined;
  }
  return {
    print: () =>
      new Promise((resolve) => {
        // Chromium holds the page while its dialog is open, Safari on a phone does not.
        window.addEventListener('afterprint', () => resolve(true), {
          once: true,
        });
        window.print();
      }),
  };
}
