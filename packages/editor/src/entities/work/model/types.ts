import type { FileMetadata, PhotoInfo } from '@photo/doc';
import type { PhotoRef } from '@photo/platform';

import type { AssetPart } from '../../../shared/lib/asset-part';

/*
 * A work: what the person did to one photo, kept so Home's Recent can open
 * it again (docs/release-plan.md §5a). Only what is ours is kept: the
 * document (steps, groups, selection), the pixels the layers draw that no
 * file has (pasted pictures, baked layers), a small thumbnail, a name and
 * when it was edited. The photo and the files put on it are never copied;
 * the work refers to them.
 */

/**
 * Where a work's photo is:
 * - `file`: a file the person has. `ref` finds it again on this device
 *   (null: it can't, so the person picks it again). Its name, type, size
 *   and time are as it was opened, to tell a changed or a different photo.
 *   `project`: the photo is inside that project file (.toollyst).
 * - `canvas`: made by the app (a blank canvas, a drawing's or Photoshop
 *   file's clear canvas), so made again: one color, or clear (null).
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
  | { kind: 'canvas'; background: string | null };

/**
 * Where an asset's pixels are found again: a part of a file the person has
 * (`ref` finds it on this device), as it was when it came in.
 */
export type AssetLink = {
  ref: PhotoRef;
  name: string;
  type: string;
  size: number | null;
  modified: number | null;
  part: AssetPart;
};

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
  /** The assets its document draws that are kept with it (no file has them). */
  assets: string[];
  /** The assets its document draws that are read from the person's files, by id. */
  linked: Record<string, AssetLink>;
  /** Anything is done to it: its document has layers. */
  edited: boolean;
  /** What the person says about it: stars, flag, label, keywords, title … */
  info: PhotoInfo;
  /** What its file says about itself (camera, date, place), read once; null when unread. */
  file: FileMetadata | null;
};

/**
 * The layout of a work's record this version writes. 2: assets from the
 * person's files are found there again (`linked`), never copied. 3: the
 * library's (`edited`, `info`, `file`).
 */
export const WORK_VERSION = 3;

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
  edited: boolean;
  info: PhotoInfo;
  file: FileMetadata | null;
};
