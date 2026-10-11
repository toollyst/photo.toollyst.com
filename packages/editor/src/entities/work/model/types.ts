import type { PhotoRef } from '@photo/platform';

/*
 * A work: what the person did to one photo, kept so Home's Recent can open
 * it again (docs/release-plan.md §5a). Only what is ours is kept: the
 * document (steps, groups, selection), the pixels the layers draw (assets:
 * pasted pictures, baked layers), a small thumbnail, a name and when it was
 * edited. The photo itself is never copied; the work refers to it.
 */

/**
 * Where a work's photo is:
 * - `file`: a file the person has. `ref` finds it again on this device
 *   (null: it can't, so the person picks it again). Its name, type, size
 *   and time are as it was opened, to tell a changed or a different photo.
 *   `project`: the photo is inside that project file (.toollyst).
 * - `canvas`: made by the app (a blank canvas, a drawing's or Photoshop
 *   file's clear canvas), so made again: one color, or clear (null).
 * - `sample`: the photo of a sample (`id`), opened from the sample again.
 */
export type WorkSource =
  | {
      kind: 'file';
      ref: PhotoRef | null;
      name: string;
      type: string;
      size: number | null;
      modified: number | null;
      project?: boolean;
    }
  | { kind: 'canvas'; background: string | null }
  | { kind: 'sample'; id: string };

/** A work's record as kept (`works/<id>/work.json`). */
export type WorkRecord = {
  version: typeof WORK_VERSION;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  /** The photo's size in pixels as it was edited. */
  width: number;
  height: number;
  source: WorkSource;
  /** The agent whose edits came last ("Edited with Claude"); null: by hand. */
  editedBy: string | null;
  /** The thumbnail kept with it; null until there is one. */
  thumb: { type: string; width: number; height: number } | null;
  /** The assets its document draws, kept with it. */
  assets: string[];
};

/** The layout of a work's record this version writes. */
export const WORK_VERSION = 1;

/** A work as Home shows it. */
export type Work = {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  editedBy: string | null;
  /** Its picture's shape: the thumbnail's, else the photo's. */
  width: number;
  height: number;
  /** The thumbnail, ready to show; null when there is none yet. */
  thumbUrl: string | null;
  source: WorkSource;
};
