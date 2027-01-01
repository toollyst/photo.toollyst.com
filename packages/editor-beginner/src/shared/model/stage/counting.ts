import { pictureAfter, usePhotoStore } from '@photo/editor';
import {
  type CountAsk,
  type CountReport,
  type LevelCounts,
  type MarkedView,
  type Rect,
  renderEngine,
  type ScopeAsk,
  type Within,
} from '@photo/engine';
import { useEffect, useState } from 'react';

/*
 * Asks the render worker to count what is shown: one picture at a time,
 * always the newest there is when the last answer is in, so counting never
 * runs behind the hand and no picture waits for it. The worker counts; the
 * window draws the numbers it is given.
 *
 * While a value is dragged only what is `live` is counted (the histogram
 * over the photo's values, what is marked as lost), small, from the picture
 * as it is then. Once everything asked of the photo is calculated, all that
 * shows is counted again from the photo at full size.
 *
 * What is looked for can move too (how far a color reaches, its range
 * dragged): an answer already asked for is shown, and then the newest asked,
 * so the picture follows the hand instead of waiting for it to stop.
 */

/** What a picture of a photo's shows: what of it is lost, where a color reaches, or the edges a sharpening keeps to. */
export type MarkView = MarkedView;
const nameOf = (view: MarkView | undefined) => JSON.stringify(view ?? null);

/** Long sides read: while the photo is still being calculated, and once it rests. */
const LEVELS = { moving: 512, resting: 1024 } as const;
const MARKS = { moving: 1024, resting: 2048 } as const;
/** Between one count of the levels and the next, while a value is dragged. */
const EVERY_MS = 100;
/** After one that says a better one is on its way. */
const AGAIN_MS = 300;

const SOURCE = 'source';

/** What more is asked of a picture than its levels. */
export type More = Pick<CountAsk, 'within' | 'colors' | 'table'> & {
  scope?: ScopeAsk;
  /** Its levels aren't wanted. */
  bare?: boolean;
  name: string;
};

const askedOf = ({ view, more }: Pick<Want, 'view' | 'more'>) =>
  `${nameOf(view)} ${more?.name ?? ''}`;

type Want = {
  photoId: string;
  /** The step whose picture is counted, or `source`. */
  step: string;
  live: boolean;
  /** What is looked for, as a picture; its levels alone when left out. */
  view?: MarkView;
  /** With that picture, its levels too: whether there is anything to show. */
  levels?: boolean;
  /** Beside its levels, or in their place: a scope, colors at places, a table of few, all of it only within a mask. `name` tells one asking from another. */
  more?: More;
  give: (report: CountReport, view: MarkView | undefined) => void;
  /** The picture last given, what was looked for in it, and how large it was read. */
  has: { chain: string; preview: boolean; view: string; side: number } | null;
  /** What was asked last, by name: not again until there is another picture. */
  spent: string | null;
  /** Nothing came of it (not drawn yet, not open): again once the photo has changed. */
  failed: boolean;
  askedAt: number;
};

const wants = new Set<Want>();
let asking = false;
let countedAt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** What a want still lacks: how large to read it, and that asking by name; null when it has it, or must wait. */
function lacking(want: Want) {
  const { photoId, step, live, view, has, spent } = want;
  const now = pictureAfter(photoId, step);
  if (!now) return null;
  // The photo as opened is always whole.
  const moving =
    step !== SOURCE && !!usePhotoStore.getState().computing[photoId];
  if (moving && !live) return null;
  const side = (view ? MARKS : LEVELS)[moving ? 'moving' : 'resting'];
  const of = askedOf(want);
  if (
    has?.chain === now.chain &&
    has.preview === now.preview &&
    has.view === of &&
    (moving || has.side === side)
  ) {
    return null;
  }
  const name = `${now.chain} ${now.preview} ${side} ${of}`;
  return name === spent ? null : { side, moving, name };
}

/** The next picture to count, or how long until there may be one. */
function next() {
  let found: { want: Want; side: number; name: string } | null = null;
  let wait = Number.POSITIVE_INFINITY;
  for (const want of wants) {
    const what = lacking(want);
    if (!what) continue;
    const left =
      what.moving && !want.view ? countedAt + EVERY_MS - performance.now() : 0;
    if (left > 0) wait = Math.min(wait, left);
    else if (!found || want.askedAt < found.want.askedAt) {
      found = { want, side: what.side, name: what.name };
    }
  }
  return { found, wait };
}

function pump() {
  if (asking) return;
  clearTimeout(timer);
  const { found, wait } = next();
  if (!found) {
    if (wait < Number.POSITIVE_INFINITY) timer = setTimeout(pump, wait);
    return;
  }
  asking = true;
  void ask(found.want, found.side, found.name).finally(() => {
    asking = false;
    if (!found.want.view) countedAt = performance.now();
    pump();
  });
}

async function ask(want: Want, side: number, name: string) {
  const { photoId, step, view, levels, more } = want;
  const of = askedOf(want);
  want.askedAt = performance.now();
  want.spent = name;
  const report = await renderEngine
    .count(photoId, {
      key: step,
      ...(view
        ? { marks: { view, side }, ...(levels ? { side: LEVELS.moving } : {}) }
        : {
            ...(more?.bare ? {} : { side }),
            ...(more?.scope ? { scope: { ...more.scope, side } } : {}),
            ...(more?.within ? { within: more.within } : {}),
            ...(more?.colors ? { colors: more.colors } : {}),
            ...(more?.table ? { table: more.table } : {}),
          }),
    })
    .catch(() => null);
  if (!report) {
    want.failed = true;
    return;
  }
  const { chain, preview } = report;
  const now = pictureAfter(photoId, step);
  const past = want.has?.chain === now?.chain && chain !== now?.chain;
  if (!wants.has(want) || past) {
    report.marks?.close();
    report.scope?.picture.close();
    return;
  }
  want.has = { chain, preview, view: of, side };
  want.give(report, view);
  if (report.unfinished) {
    setTimeout(() => {
      want.has = null;
      want.spent = null;
      pump();
    }, AGAIN_MS);
  }
}

/** Counts a picture for as long as it is wanted. */
function wantCount(
  asked: Pick<
    Want,
    'photoId' | 'step' | 'live' | 'view' | 'levels' | 'more' | 'give'
  >,
) {
  const want: Want = {
    ...asked,
    has: null,
    spent: null,
    failed: false,
    askedAt: 0,
  };
  wants.add(want);
  pump();
  return want;
}

usePhotoStore.subscribe(({ results, computing }, before) => {
  if (!wants.size) return;
  if (results === before.results && computing === before.computing) return;
  for (const want of wants) {
    const { photoId } = want;
    if (
      want.failed &&
      (results[photoId] !== before.results[photoId] ||
        computing[photoId] !== before.computing[photoId])
    ) {
      want.failed = false;
      want.spent = null;
    }
  }
  pump();
});

/**
 * The levels of a photo's picture after a step (`source`: as opened), those
 * of another photo never: null until they are here. `live`: also while a
 * value is dragged. `on`: whether they show; nothing is counted unseen.
 */
export function useLevels(
  photoId: string,
  step: string | null,
  { live = false, on = true }: { live?: boolean; on?: boolean } = {},
): LevelCounts | null {
  const [given, setGiven] = useState<{
    photoId: string;
    levels: LevelCounts;
  } | null>(null);
  useEffect(() => {
    if (!on || !step) return;
    const want = wantCount({
      photoId,
      step,
      live,
      give: ({ levels }) => levels && setGiven({ photoId, levels }),
    });
    return () => {
      wants.delete(want);
    };
  }, [photoId, step, live, on]);
  return given?.photoId === photoId ? given.levels : null;
}

/**
 * Gives a picture of where a photo's is lost, a color reaches or a
 * sharpening keeps to, now and as it changes, until stopped; where it lies
 * in the photo when it is only a part, and with its levels when `levels`
 * asks for them.
 * `look`: something else is looked for in it from here.
 */
export function watchMarks(
  photoId: string,
  step: string,
  { view, levels = false }: { view: MarkView; levels?: boolean },
  give: (
    marks: ImageBitmap,
    view: MarkView,
    more: { levels?: LevelCounts; box?: Rect },
  ) => void,
): { look: (view: MarkView) => void; stop: () => void } {
  const want = wantCount({
    photoId,
    step,
    live: true,
    view,
    levels,
    give: ({ marks, levels, box }, view) => {
      if (marks && view) give(marks, view, { levels, box });
    },
  });
  return {
    look(view) {
      want.view = view;
      pump();
    },
    stop() {
      wants.delete(want);
    },
  };
}

/**
 * Has more of a photo's picture read than its levels, now and as it
 * changes, until stopped. `ask`: something else from here; null, nothing.
 */
export function watchCount(
  photoId: string,
  step: string,
  more: More | null,
  give: (report: CountReport) => void,
): { ask: (more: More | null) => void; stop: () => void } {
  const make = (more: More) =>
    wantCount({ photoId, step, live: true, more, give });
  let want = more && make(more);
  return {
    ask(next) {
      if (!next) {
        if (want) wants.delete(want);
        want = null;
      } else if (want) {
        want.more = next;
        pump();
      } else want = make(next);
    },
    stop() {
      if (want) wants.delete(want);
      want = null;
    },
  };
}

/** A photo's picture counted: its levels, and the scope asked for with it. */
export type Counted = {
  levels: LevelCounts;
  scope: { picture: ImageBitmap; shown: number; kind: ScopeAsk } | null;
};

/**
 * `useLevels`, with a scope of the same picture, and both only within a
 * mask when there is one. The scope's picture is let go of once the next is
 * here: whoever shows it draws it as it is given.
 */
export function useCounted(
  photoId: string,
  step: string | null,
  {
    on,
    scope,
    within,
  }: {
    on: boolean;
    scope: ScopeAsk | null;
    within: { mask: Within; name: string } | null;
  },
): Counted | null {
  const [given, setGiven] = useState<(Counted & { photoId: string }) | null>(
    null,
  );
  useEffect(() => {
    if (!on || !step) return;
    let last: ImageBitmap | null = null;
    const watch = watchCount(
      photoId,
      step,
      {
        name: `${scope?.kind} ${scope?.near} ${within?.name}`,
        ...(scope ? { scope } : {}),
        ...(within ? { within: within.mask } : {}),
      },
      ({ levels, scope: seen }) => {
        if (!levels) return;
        const before = last;
        last = seen?.picture ?? null;
        setGiven({
          photoId,
          levels,
          scope: seen && scope ? { ...seen, kind: scope } : null,
        });
        // Once nothing draws from it any more.
        if (before)
          requestAnimationFrame(() => setTimeout(() => before.close()));
      },
    );
    return () => watch.stop();
  }, [photoId, step, on, scope, within]);
  return given?.photoId === photoId ? given : null;
}
