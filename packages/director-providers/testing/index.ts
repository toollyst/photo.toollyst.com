// A window in memory, for tests: photos with their documents, and what a
// window does with an edit (drafts it, or commits it for callers that may
// write). With it the providers run with no store and no render worker.

import type { JsonValue, ToolContext } from '@photo/director';
import { combinePaths, type Paper } from '@photo/engine';
import { type Edit, type PhotoDocument, settle } from '@photo/engine-director';
import paper from 'paper/dist/paper-core.js';

import type {
  DocumentDeps,
  PhotoView,
  RenderDeps,
  RunDeps,
  SavedRecipe,
  WorkspaceDeps,
  WorkspaceView,
} from '../src';

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

export type MemoryWindow = DocumentDeps &
  RenderDeps &
  WorkspaceDeps & {
    /** The photos as committed. */
    committed: Map<string, PhotoDocument>;
    /** Drafts not accepted yet, by photo. */
    drafts: Map<string, PhotoDocument>;
    /** Every edit taken, in order. */
    taken: { photoId: string; label: string }[];
    rendered: { photoId: string; longestSide: number }[];
    exported: { photoId: string; saveFor: string; format: string | null }[];
    activeId: string | null;
    /** Start or Samples while no photo shows. */
    page: 'start' | 'samples';
    shownWindows: Record<string, boolean>;
    renamed: Record<string, string>;
  };

const WINDOWS = [
  { id: 'photos', title: 'Photos', side: 'left' },
  { id: 'layers', title: 'Layers', side: 'left' },
  { id: 'tools', title: 'Tools', side: 'right' },
  { id: 'properties', title: 'Properties', side: 'right' },
] as const;

type History = { past: PhotoDocument[]; future: PhotoDocument[] };

export function createMemoryWindow(
  names: string[] = ['beach.jpg'],
  recipes: SavedRecipe[] = [],
): MemoryWindow {
  const open = [...names];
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
    exported: [],
    activeId: names[0] ?? null,
    page: 'start',
    shownWindows: {},
    renamed: {},
    maxSize: 2048,
    workspace: (): WorkspaceView => ({
      view: 'pro',
      showing: window.activeId
        ? { kind: 'photo', photoId: window.activeId }
        : { kind: window.page },
      tabs: [...open],
      windows: WINDOWS.map((each) => ({
        ...each,
        shown: window.shownWindows[each.id] !== false,
      })),
    }),
    show(_context, target) {
      if (target.kind === 'photo') window.activeId = target.photoId;
      else {
        window.activeId = null;
        window.page = target.kind;
      }
    },
    select(_context, photoId, selection) {
      const now = committed.get(photoId) ?? EMPTY;
      committed.set(photoId, { ...now, selection });
      window.activeId = photoId;
    },
    setWindow(_context, windowId, shown) {
      window.shownWindows[windowId] = shown;
    },
    close(_context, photoId) {
      open.splice(open.indexOf(photoId), 1);
      committed.delete(photoId);
      drafts.delete(photoId);
      if (window.activeId === photoId) window.activeId = open.at(-1) ?? null;
    },
    photos: () => ({
      activeId: window.activeId,
      photos: open.map(
        (name): PhotoView => ({
          id: name,
          name: window.renamed[name] ?? name,
          width: 1600,
          height: 1200,
          frame: { width: 1600, height: 1200 },
          document: drafts.get(name) ?? committed.get(name) ?? EMPTY,
          proposed: drafts.has(name),
        }),
      ),
    }),
    recipes: () => recipes,
    // The window loads paper.js from a CDN; here it is the copy in node_modules.
    combinePaths: async (_context, op, outlines) =>
      combinePaths(paper as unknown as Paper, op, outlines),
    saveRecipe(_context, name, steps) {
      const recipe = { id: `recipe-${recipes.length + 1}`, name, steps };
      recipes.push(recipe);
      return recipe;
    },
    renameRecipe(_context, recipeId, name) {
      const recipe = recipes.find((each) => each.id === recipeId);
      if (recipe) recipe.name = name;
    },
    removeRecipe(_context, recipeId) {
      recipes.splice(
        recipes.findIndex((each) => each.id === recipeId),
        1,
      );
    },
    async newCanvas(_context, { width, height, name }) {
      const id = `${name ?? 'Canvas'} ${width}x${height}.png`;
      open.push(id);
      committed.set(id, EMPTY);
      window.activeId = id;
      return id;
    },
    async openImage(_context, { name }) {
      open.push(name);
      committed.set(name, EMPTY);
      window.activeId = name;
      return name;
    },
    async duplicatePhoto(_context, photoId) {
      const id = `${photoId} copy`;
      open.push(id);
      committed.set(id, committed.get(photoId) ?? EMPTY);
      window.activeId = id;
      return id;
    },
    renamePhoto(_context, photoId, name) {
      window.renamed[photoId] = name;
    },
    recipeLink: async (_context, recipe) =>
      `https://photo.example/#recipe=${encodeURIComponent(recipe.name)}`,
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
    async exportFile(_context, photoId, saveFor, format) {
      window.exported.push({ photoId, saveFor, format });
      return {
        name: `${photoId}-output.jpg`,
        mimeType: 'image/jpeg',
        data: '/9j/4AAQ',
        bytes: 6,
      };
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

/**
 * A sandbox for tests: runs the script in this realm, with only `photo`
 * and `console` given. It does not keep the script from anything (the
 * window's worker does); it runs the calls and the timeout as that does.
 */
export const testSandbox: RunDeps['sandbox'] = async (job) => {
  const logs: string[] = [];
  const say = (...values: unknown[]) =>
    logs.push(
      values
        .map((value) =>
          typeof value === 'string' ? value : JSON.stringify(value),
        )
        .join(' '),
    );
  const photo: Record<string, unknown> = {
    call: (name: string, args: JsonValue = {}) => job.call(name, args),
  };
  for (const [method, name] of Object.entries(job.methods)) {
    photo[method] = (args: JsonValue = {}) => job.call(name, args);
  }
  const AsyncFunction = Object.getPrototypeOf(async () => {})
    .constructor as new (
    ...args: string[]
  ) => (...values: unknown[]) => Promise<unknown>;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const script = new AsyncFunction('photo', 'console', job.code);
    const value = await Promise.race([
      script(photo, { log: say, info: say, warn: say, error: say }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(Object.assign(new Error('Too slow.'), { timedOut: true })),
          job.timeoutMs,
        );
      }),
    ]);
    return {
      logs,
      ...(value === undefined
        ? {}
        : { value: JSON.parse(JSON.stringify(value)) as JsonValue }),
    };
  } catch (error) {
    return {
      logs,
      error: error instanceof Error ? error.message : String(error),
      ...((error as { timedOut?: boolean }).timedOut ? { timedOut: true } : {}),
    };
  } finally {
    clearTimeout(timer);
  }
};
