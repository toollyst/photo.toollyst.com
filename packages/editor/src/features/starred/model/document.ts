/*
 * Starred tools are pinned to the top of the Tools window from the first
 * paint. The Starred section holds a hidden row for every tool; an inline
 * script copies the starred ids to <html data-starred-tools> before the app
 * loads, and CSS keyed on that attribute shows their rows and fills their
 * stars. The store keeps the attribute in sync afterwards.
 */

export const STARRED_STORAGE_KEY = 'toollyst:starred';

function apply(root: HTMLElement, tools: string[]) {
  if (tools.length) root.setAttribute('data-starred-tools', tools.join(' '));
  else root.removeAttribute('data-starred-tools');
}

export function applyStarredToDocument(tools: string[]): void {
  apply(document.documentElement, tools);
}

/** Runs before the first paint. Mirrors `apply` without imports. */
export const starredBootScript = `(function(){try{var s=JSON.parse(localStorage.getItem(${JSON.stringify(STARRED_STORAGE_KEY)})||'null');if(!s||!Array.isArray(s.tools))return;(${apply.toString()})(document.documentElement,s.tools.filter(function(t){return typeof t==='string'}))}catch(e){}})();`;

/**
 * Rules for every tool that can be starred. Unlayered, so they win over the
 * `hidden` and `invisible` utilities the rows start with.
 */
export function starredToolsCss(ids: readonly string[]): string {
  return [
    ':root[data-starred-tools] [data-starred-section]{display:block}',
    ...ids.map((id) => {
      const on = `:root[data-starred-tools~="${id}"]`;
      const star = `${on} [data-star-toggle="${id}"]`;
      return `${on} [data-starred-row="${id}"]{display:flex}${star}{visibility:visible;color:var(--color-warning)}${star} svg{fill:currentColor}`;
    }),
  ].join('\n');
}
