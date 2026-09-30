/*
 * Quick and Pro are two views of the same workspace. The view is drawn from
 * `data-app-view` on <html>, not from React state: an inline script sets it
 * from localStorage before the first paint, and CSS hides what the other view
 * shows (`.quick-only`, `.pro-only` in app.css). With nothing saved, the
 * attribute is absent and the page shows Quick.
 */

export type AppView = 'quick' | 'pro';

export const VIEW_STORAGE_KEY = 'toollyst:view';

function apply(root: HTMLElement, view: string) {
  if (view === 'quick' || view === 'pro') {
    root.setAttribute('data-app-view', view);
  }
}

export function applyViewToDocument(view: AppView): void {
  apply(document.documentElement, view);
}

/** Runs before the first paint. Mirrors `apply` without imports. */
export const viewBootScript = `(function(){try{(${apply.toString()})(document.documentElement,localStorage.getItem(${JSON.stringify(VIEW_STORAGE_KEY)})||'')}catch(e){}})();`;
