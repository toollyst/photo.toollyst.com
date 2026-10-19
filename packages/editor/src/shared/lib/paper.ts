import type { Paper } from '@photo/engine';

import { cdnConfig } from '../config/cdn';

let paper: Promise<Paper> | null = null;

/**
 * paper.js, loaded from the CDN the first time outlines are combined or
 * reshaped (Combine shapes, a selection made a path, Outline stroke, Offset
 * path, Simplify, Smooth).
 */
export function loadPaper(): Promise<Paper> {
  paper ??= import(
    /* webpackIgnore: true */ /* turbopackIgnore: true */ cdnConfig.paper
  ).then(
    (module: { default: Paper }) => module.default,
    (error: unknown) => {
      // Let the next try load it again, e.g. once the connection is back.
      paper = null;
      throw error;
    },
  );
  return paper;
}
