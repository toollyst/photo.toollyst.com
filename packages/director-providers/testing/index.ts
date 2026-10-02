// A window in memory, for tests: photos with their documents, and what a
// window does with an edit (drafts it, or commits it for callers that may
// write). With it the providers run with no store and no render worker.

import type { ToolContext } from '@photo/director';
import { type Edit, type PhotoDocument, settle } from '@photo/engine-director';

import type { DocumentDeps, PhotoView, RenderDeps, SavedRecipe } from '../src';

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

export type MemoryWindow = DocumentDeps &
  RenderDeps & {
    /** The photos as committed. */
    committed: Map<string, PhotoDocument>;
    /** Drafts not accepted yet, by photo. */
    drafts: Map<string, PhotoDocument>;
    /** Every edit taken, in order. */
    taken: { photoId: string; label: string }[];
    rendered: { photoId: string; longestSide: number }[];
    activeId: string | null;
  };

type History = { past: PhotoDocument[]; future: PhotoDocument[] };

export function createMemoryWindow(
  names: string[] = ['beach.jpg'],
  recipes: SavedRecipe[] = [],
): MemoryWindow {
  const committed = new Map(names.map((name) => [name, EMPTY]));
  const drafts = new Map<string, PhotoDocument>();
  const histories = new Map<string, History>();
  const historyOf = (photoId: string) => {
    let history = histories.get(photoId);
    if (!history) {
      history = { past: [], future: [] };
      histories.set(photoId, history);
    }
    return history;
  };
  const window: MemoryWindow = {
    committed,
    drafts,
    taken: [],
    rendered: [],
    activeId: names[0] ?? null,
    maxSize: 2048,
    photos: () => ({
      activeId: window.activeId,
      photos: names.map(
        (name): PhotoView => ({
          id: name,
          name,
          width: 1600,
          height: 1200,
          document: drafts.get(name) ?? committed.get(name) ?? EMPTY,
          proposed: drafts.has(name),
        }),
      ),
    }),
    recipes: () => recipes,
    apply(context: ToolContext, photoId: string, edit: Edit<unknown>) {
      const now = drafts.get(photoId) ?? committed.get(photoId) ?? EMPTY;
      const after = settle(now, edit);
      window.taken.push({ photoId, label: edit.label });
      if (context.caller.scopes.includes('write')) {
        const history = historyOf(photoId);
        history.past.push(now);
        history.future = [];
        committed.set(photoId, after);
        return 'applied';
      }
      drafts.set(photoId, after);
      return 'proposed';
    },
    history(_context, photoId, action) {
      const history = historyOf(photoId);
      const [from, to] =
        action === 'undo'
          ? [history.past, history.future]
          : [history.future, history.past];
      const back = from.pop();
      if (!back) return null;
      to.push(committed.get(photoId) ?? EMPTY);
      committed.set(photoId, back);
      return 'the last change';
    },
    async render({ photoId, longestSide }) {
      window.rendered.push({ photoId, longestSide });
      return {
        data: 'UklGRg==',
        mimeType: 'image/webp',
        width: longestSide,
        height: Math.round(longestSide * 0.75),
      };
    },
  };
  return window;
}
