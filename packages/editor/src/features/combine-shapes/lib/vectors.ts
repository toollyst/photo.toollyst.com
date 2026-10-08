import {
  isOutlineProblem,
  type OutlineProblem,
  outlineText,
  type PathEnd,
  type TextOutline,
} from '@photo/engine';
import {
  convertTextToPath,
  editPathPoints,
  joinPaths,
  type PathPointEdit,
  pathFits,
  textStepProps,
} from '@photo/engine-director';
import { toast } from '@photo/ui/components/toast';

import { type Photo, usePhotoStore } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { layerFrame } from './combine';

/*
 * Text into shapes and a path's points, for the screens that will offer
 * them (no button or key here yet) and the agent's tools: the window's part
 * is loading the font's files; the edits are engine-director's.
 */

/** The selected step, when it draws text that can become shapes. */
export function selectedText(photo: Photo) {
  const { selection } = photo;
  if (selection.kind !== 'step') return undefined;
  return textStepProps(photo, selection.stepId) ? selection.stepId : undefined;
}

/**
 * A text step's letters as outlines in the picture its layers draw on,
 * its font's files loaded first. A problem when they can't be made: a
 * device font, files that did not load, a letter the font lacks.
 */
export async function textOutlineOf(
  photo: Photo,
  stepId: string,
): Promise<TextOutline | OutlineProblem> {
  const props = textStepProps(photo, stepId);
  if (!props) return { problem: 'not-outlinable' };
  return outlineText(props, layerFrame(photo));
}

/**
 * Letters as outlines from a text step's values, in `frame`: for an agent,
 * whose step may be one it proposed and the photo does not have yet.
 */
export const outlineTextIn = (
  props: Record<string, unknown>,
  frame: { width: number; height: number },
) => outlineText(props, frame);

/** What to tell the person when text can't become shapes. */
export function outlineProblemText(problem: OutlineProblem): {
  title: string;
  description: string;
} {
  const title = translate('Could not make shapes of the text');
  switch (problem.problem) {
    case 'not-outlinable':
      return {
        title,
        description: translate(
          'Only text in one of the Google fonts can become shapes, and not when it repeats across the photo. Pick a Google font in Font.',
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
 * person is told why.
 */
export async function convertTextToShapes(
  photoId: string,
  stepId?: string,
): Promise<boolean> {
  const photo = usePhotoStore.getState().photos[photoId];
  const id = stepId ?? (photo ? selectedText(photo) : undefined);
  if (!photo || !id) return false;
  const outline = await textOutlineOf(photo, id);
  if (isOutlineProblem(outline)) {
    toast.add({ type: 'error', ...outlineProblemText(outline) });
    return false;
  }
  if (!pathFits(outline.path)) {
    toast.add({
      type: 'error',
      title: translate('Could not make shapes of the text'),
      description: translate(
        'There is too much text for one shape. Split it into shorter texts.',
      ),
    });
    return false;
  }
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) =>
      convertTextToPath(now, id, outline, layerFrame(now)),
    );
  return done !== undefined;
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
