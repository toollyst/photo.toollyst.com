import {
  type BlendSpacing,
  blendSteps,
  changeLiveBlend,
  type Edit,
  editPathPoints,
  endLiveBlend,
  erasePaths,
  joinAlong,
  joinPaths,
  type LiquifyDrag,
  liquifyPaths,
  makeLiveBlend,
  type PathDrag,
  type PathPointEdit,
  type PhotoDocument,
  smoothPaths,
  textStepProps,
  thenEdit,
  toPathFlow,
} from '@photo/doc';
import type { OutlineProblem, PathEnd } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  layerFrame,
  type Photo,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';

/*
 * Text into shapes and a path's points, for the screens that will offer
 * them (no button or key here yet) and the agent's tools: the window's part
 * is loading the font's files; the edits are doc's.
 */

/** The selected step, when it draws text that can become shapes. */
function selectedText(photo: Photo) {
  const { selection } = photo;
  if (selection.kind !== 'step') return undefined;
  return textStepProps(photo, selection.stepId) ? selection.stepId : undefined;
}

/** What to tell the person when text can't become shapes. */
function outlineProblemText(problem: OutlineProblem): {
  title: string;
  description: string;
} {
  const title = translate('Could not make shapes of the text');
  switch (problem.problem) {
    case 'not-outlinable':
      return {
        title,
        description: translate(
          'Text that repeats across the photo, or whose box is mirrored or slanted, can’t become shapes.',
        ),
      };
    case 'device-font':
      return {
        title,
        description: translate(
          'This device draws the font with a face it doesn’t share. Pick a Google font or an installed font in Font.',
        ),
      };
    case 'unavailable':
      return {
        title,
        description: translate(
          'The font did not load. Check the connection and try again.',
        ),
      };
    case 'missing-letter':
      return {
        title,
        description: translate('The font has no “{letter}”.', {
          letter: problem.letter,
        }),
      };
  }
}

/**
 * Convert text to shapes (Illustrator's Create Outlines): the text step
 * (the selected one when not given) becomes a path layer of its letters.
 * Loads the font's files the first time. False when it did not happen; the
 * person is told why. `then`: what is done with the path besides, the same
 * undo.
 */
export async function convertTextToShapes(
  photoId: string,
  stepId?: string,
  then: (now: PhotoDocument, id: string) => Edit<unknown> | null = () => null,
): Promise<boolean> {
  const photo = usePhotoStore.getState().photos[photoId];
  const id = stepId ?? (photo ? selectedText(photo) : undefined);
  if (!photo || !id) return false;
  if (!textStepProps(photo, id)) {
    toast.add({
      type: 'error',
      ...outlineProblemText({ problem: 'not-outlinable' }),
    });
    return false;
  }
  const outcome = commitFlow(
    photoId,
    thenEdit(await toPathFlow(photo, id, photoPorts(photoId)), then),
  );
  if (outcome.done) return true;
  if (toldChanged(outcome)) return false;
  const why = outcome.problem;
  if (why.problem === 'too-long') {
    toast.add({
      type: 'error',
      title: translate('Could not make shapes of the text'),
      description: translate(
        'There is too much text for one shape. Split it into shorter texts.',
      ),
    });
  } else if (
    why.problem === 'not-outlinable' ||
    why.problem === 'device-font' ||
    why.problem === 'unavailable' ||
    why.problem === 'missing-letter'
  ) {
    toast.add({ type: 'error', ...outlineProblemText(why) });
  }
  return false;
}

/**
 * One change to a path layer's points (add on a segment, delete, cut,
 * join ends, reverse, close, open; see `PathPointEdit`). False when there
 * was nothing to do.
 */
export function editPath(
  photoId: string,
  stepId: string,
  edit: PathPointEdit,
): boolean {
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) => editPathPoints(now, stepId, edit));
  return done !== undefined;
}

/**
 * Two path layers' open ends joined into one path (`b` goes into `a`, its
 * layer going when nothing is left on it). False when they can't be.
 */
export function joinPathLayers(
  photoId: string,
  a: { stepId: string; subpath: number; end: PathEnd },
  b: { stepId: string; subpath: number; end: PathEnd },
): boolean {
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) => joinPaths(now, a, b, layerFrame(now)));
  return done !== undefined;
}

/** An edit a hand made, seen at the size of the screen first. */
const byHand = <R>(edit: Edit<R> | null) => edit && { ...edit, live: true };

/** The Path Eraser: what a drag passes over taken out of the path layers. The ids changed; null when it touches none. */
export function erasePathLayers(
  photoId: string,
  drag: PathDrag & { ids?: readonly string[] | null },
): string[] | null {
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) => byHand(erasePaths(now, drag, layerFrame(now))));
  return done ?? null;
}

/** The Smooth tool: the path layers a drag passes over made smoother, with fewer points. The ids changed; null when none. */
export function smoothPathLayers(
  photoId: string,
  drag: PathDrag & { smooth?: number; ids?: readonly string[] | null },
): string[] | null {
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) => byHand(smoothPaths(now, drag, layerFrame(now))));
  return done ?? null;
}

/** What a live blend is made of, or what is done to one (by any of its steps as `from`). */
export type LiveBlendInput = {
  from: string;
  to?: string;
  action?: 'make' | 'change' | 'release' | 'expand' | 'reverse';
  spacing?: BlendSpacing;
  spine?: string | null;
  orient?: 'page' | 'path';
};

/**
 * Illustrator's live Blend: made between `from` and `to` (its steps made
 * again when either changes), or changed, released, expanded or reversed.
 * The ids of its steps; null when they can't blend or nothing changes.
 */
export function liveBlend(
  photoId: string,
  { from, to, action = 'make', spacing, spine, orient }: LiveBlendInput,
): string[] | null {
  return (
    usePhotoStore.getState().edit(photoId, (now) => {
      const frame = layerFrame(now);
      if (action === 'release' || action === 'expand') {
        return endLiveBlend(now, from, action);
      }
      if (action === 'make') {
        return to
          ? makeLiveBlend(now, {
              from,
              to,
              spacing: spacing ?? { kind: 'smooth' },
              ...(spine ? { spine } : {}),
              ...(orient ? { orient } : {}),
              frame,
            })
          : null;
      }
      return changeLiveBlend(
        now,
        from,
        {
          ...(spacing ? { spacing } : {}),
          ...(spine !== undefined ? { spine } : {}),
          ...(orient ? { orient } : {}),
          ...(action === 'reverse' ? { reverse: true } : {}),
        },
        frame,
      );
    }) ?? null
  );
}

/** Illustrator's Liquify tools: the shapes and paths a drag of the brush reaches moved by it (a shape made a path). The ids changed; null when it reaches none. */
export function liquifyPathLayers(
  photoId: string,
  drag: LiquifyDrag,
): string[] | null {
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) => liquifyPaths(now, drag, layerFrame(now)));
  return done ?? null;
}

/** The Join tool: a scrub between two open ends joins them. The path's id; null when it is near fewer than two ends. */
export function joinWithScrub(photoId: string, drag: PathDrag): string | null {
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) => byHand(joinAlong(now, drag, layerFrame(now))));
  return done ?? null;
}

/**
 * Illustrator's Blend: `count` steps between two shapes, paths or texts,
 * just above the first (one undo). Their ids; null when the two can't
 * blend (a text and a shape, outlines whose points don't line up).
 */
export function blendShapes(
  photoId: string,
  from: string,
  to: string,
  count: number,
): string[] | null {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  const frame = layerFrame(photo);
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (now) => blendSteps(now, { from, to, count, frame })) ??
    null
  );
}
