import {
  NO_INFO,
  readDocument,
  type SavedDocument,
  savedDocument,
} from '@photo/doc';

import { WORK_VERSION, type WorkRecord } from '../model/types';

/*
 * The photo history that came before works kept a copy of each photo and
 * its output (`history/photos/<id>/{meta.json, source, output, …}`). A
 * work keeps no copy: this reads an old record into a work with the same
 * settings, and leaves the copies behind to be deleted. Its photo is then
 * picked again when the work opens, as for a pasted picture.
 */

/** The side the old history drew its thumbnails at. */
const OLD_THUMB_SIDE = 176;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const size = (value: unknown) =>
  isObject(value) &&
  typeof value.width === 'number' &&
  typeof value.height === 'number' &&
  value.width > 0 &&
  value.height > 0
    ? {
        width: value.width,
        height: value.height,
        type: typeof value.type === 'string' ? value.type : '',
      }
    : null;

/** An old record's steps: version 1 named a step's values `params`. */
const stepsOf = (meta: Record<string, unknown>) =>
  Array.isArray(meta.steps)
    ? meta.steps.map((step) => {
        if (!isObject(step) || meta.version !== 1) return step;
        const { params, ...rest } = step;
        return { ...rest, values: params };
      })
    : null;

export type WorkFromHistory = {
  record: WorkRecord;
  document: SavedDocument;
  /** The old thumbnail to keep as the work's: of the output when it had one. */
  thumbFile: 'output-thumb' | 'source-thumb';
};

/**
 * A work from an old history record (its meta.json), keeping its name,
 * times, layers and the assets they draw; null when it can't be read.
 */
export function workFromHistory(meta: unknown): WorkFromHistory | null {
  if (!isObject(meta) || (meta.version !== 1 && meta.version !== 2)) {
    return null;
  }
  const { id, name } = meta;
  const source = size(meta.source);
  const steps = stepsOf(meta);
  if (typeof id !== 'string' || !id || typeof name !== 'string' || !source) {
    return null;
  }
  let document: SavedDocument;
  try {
    // Kept before documents had versions: the first version's shape.
    document = savedDocument(
      readDocument({
        version: 1,
        steps,
        groups: meta.groups ?? {},
        selection: meta.selection,
      }),
    );
  } catch {
    return null;
  }
  const output = size(meta.output);
  const pictured = output ?? source;
  const scale = Math.min(
    1,
    OLD_THUMB_SIDE / pictured.width,
    OLD_THUMB_SIDE / pictured.height,
  );
  const now = Date.now();
  const createdAt = typeof meta.createdAt === 'number' ? meta.createdAt : now;
  return {
    record: {
      version: WORK_VERSION,
      id,
      name,
      createdAt,
      updatedAt:
        typeof meta.updatedAt === 'number' ? meta.updatedAt : createdAt,
      width: source.width,
      height: source.height,
      source: {
        kind: 'file',
        ref: null,
        name,
        type: source.type,
        size: null,
        modified: null,
      },
      editedBy: null,
      thumb: {
        type: 'image/png',
        width: Math.max(1, Math.round(pictured.width * scale)),
        height: Math.max(1, Math.round(pictured.height * scale)),
      },
      assets: Array.isArray(meta.assets)
        ? meta.assets.filter((each): each is string => typeof each === 'string')
        : [],
      linked: {},
      edited: document.steps.length > 0,
      info: NO_INFO,
      file: null,
    },
    document,
    thumbFile: output ? 'output-thumb' : 'source-thumb',
  };
}
