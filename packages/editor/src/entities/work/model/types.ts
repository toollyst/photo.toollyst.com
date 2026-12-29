import type { FileMetadata, Merged, PhotoAnswers, PhotoInfo } from '@photo/doc';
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
 *   `project`: the photo is inside that project file (.toollyst);
 *   `inProject`: it is one of the other photos the file carries, by its id
 *   there, not the file's own.
 * - `canvas`: made by the app (a blank canvas, a drawing's or Photoshop
 *   file's clear canvas), so made again: one color, or clear (null).
 * - `made`: pixels the app made (several shots merged), kept with it as
 *   one of its `assets`: opened again as they are, never made again.
 *   `merged`: what of and how, for merging them anew; null for what isn't
 *   a merge (a collage).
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
      inProject?: string;
    }
  | { kind: 'canvas'; background: string | null }
  | { kind: 'made'; asset: string; merged: Merged | null };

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
  /**
   * It came in without its photo being opened (an import): `width` and
   * `height` are about its own, as a camera RAW's picture of itself says.
   * Gone once it opens.
   */
  unopened?: true;
  /** What the person says about it: stars, flag, label, keywords, title … */
  info: PhotoInfo;
  /** What its file says about itself (camera, date, place), read once; null when unread. */
  file: FileMetadata | null;
  /**
   * Bits a sample of the file it opened from, when more than 8
   * (`Photo.sourceBits`): a canvas made again (a layered Photoshop file's)
   * keeps them; a file read again says its own.
   */
  bits?: number;
  /** When its photo last opened as another picture, unedited (`Photo.otherSince`). */
  otherSince?: number;
  /**
   * What models answered for its layers, and every such answer there may be
   * a file of (`answers/<key>`): named here before one is written, and until
   * after it is gone, so none is ever forgotten there. Whether one is there
   * is the file's to say. `of`: the layers it is the list of
   * (`layersDigest`); beside others, the answers are known by the photo's
   * pixels alone.
   */
  answers?: PhotoAnswers & { files: readonly string[]; of?: string };
  /**
   * What was done to it, kept to go back to (`doc`'s `history-log.ts`): the
   * files its log is in, in turn (`history/<name>`), and what only the
   * history uses of the `assets`, the `linked` and the answers' files.
   * `cut`: it doesn't begin with the photo as it opened. Unset while there
   * is none. Never in a project file, nor a copy of the work.
   */
  history?: WorkHistory;
};

export type WorkHistory = {
  files: readonly string[];
  past: { assets: readonly string[]; answers: readonly string[] };
  cut?: true;
};

/** The layout of a work's record this version writes, and the only one it reads. */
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
  /** How many pixels the photo itself has. */
  size: { width: number; height: number };
  /**
   * Which picture its thumbnail is, for `useWorkThumb` to show: another once
   * it is made anew; null when there is none yet.
   */
  picture: number | null;
  source: WorkSource;
  edited: boolean;
  info: PhotoInfo;
  file: FileMetadata | null;
  /** Every reference it holds to the person's files. */
  refs: readonly string[];
  /** The files of its own it keeps beside its settings: pixels, what models answered. */
  keeps: readonly string[];
  /** Those of them that are there for its history alone. */
  past: readonly string[];
};
