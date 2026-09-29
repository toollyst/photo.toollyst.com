/*
 * The saved layout is drawn from CSS variables and a `data-ws-hide` attribute on
 * <html>, not from React state. An inline script sets them before the first
 * paint, so a reload shows the saved layout right away instead of jumping to
 * it after the app loads. The store keeps them in sync afterwards.
 */

export const LAYOUT_STORAGE_KEY = 'workspace-layout';

export type LayoutSnapshot = {
  panes: Record<string, boolean>;
  leftWidth: number;
  rightWidth: number;
  photosRatio: number;
  toolsRatio: number;
};

function apply(root: HTMLElement, state: LayoutSnapshot) {
  root.style.setProperty('--ws-left-width', `${state.leftWidth}px`);
  root.style.setProperty('--ws-right-width', `${state.rightWidth}px`);
  root.style.setProperty('--ws-photos-ratio', String(state.photosRatio));
  root.style.setProperty('--ws-tools-ratio', String(state.toolsRatio));
  root.setAttribute(
    'data-ws-hide',
    Object.keys(state.panes)
      .filter((pane) => !state.panes[pane])
      .join(' '),
  );
}

export function applyLayoutToDocument(state: LayoutSnapshot): void {
  apply(document.documentElement, state);
}

/** Runs before the first paint. Mirrors `apply` without imports. */
export const layoutBootScript = `(function(){try{var s=JSON.parse(localStorage.getItem(${JSON.stringify(LAYOUT_STORAGE_KEY)})||'null');s=s&&s.state;if(!s||!s.panes)return;(${apply.toString()})(document.documentElement,s)}catch(e){}})();`;
