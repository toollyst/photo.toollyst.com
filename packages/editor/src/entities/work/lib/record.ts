import { readAssetPart } from '../../../shared/lib/asset-part';
import {
  type AssetLink,
  WORK_VERSION,
  type WorkRecord,
  type WorkSource,
} from '../model/types';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const number = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const orNull = <T>(value: unknown, is: (value: unknown) => value is T) =>
  is(value) ? value : null;

const isString = (value: unknown): value is string => typeof value === 'string';

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function readSource(value: unknown): WorkSource | null {
  if (!isObject(value)) return null;
  if (value.kind === 'canvas') {
    return { kind: 'canvas', background: orNull(value.background, isString) };
  }
  if (value.kind === 'sample') {
    return isString(value.id) && value.id
      ? { kind: 'sample', id: value.id }
      : null;
  }
  if (value.kind !== 'file' || !isString(value.name)) return null;
  return {
    kind: 'file',
    ref: orNull(value.ref, isString),
    name: value.name,
    type: isString(value.type) ? value.type : '',
    size: orNull(value.size, isNumber),
    modified: orNull(value.modified, isNumber),
    ...(value.project === true ? { project: true } : {}),
  };
}

function readLinks(value: unknown): Record<string, AssetLink> {
  const links: Record<string, AssetLink> = {};
  if (!isObject(value)) return links;
  for (const [id, link] of Object.entries(value)) {
    if (!isObject(link) || !isString(link.ref) || !link.ref) continue;
    const part = readAssetPart(link.part);
    if (!part || !isString(link.name)) continue;
    links[id] = {
      ref: link.ref,
      name: link.name,
      type: isString(link.type) ? link.type : '',
      size: orNull(link.size, isNumber),
      modified: orNull(link.modified, isNumber),
      part,
    };
  }
  return links;
}

/**
 * A kept work record as this version reads it, or null when it is not one
 * (damaged, or written by a newer version: skipped, never overwritten here).
 * Version 1 kept every asset with the work: it reads with nothing linked.
 */
export function readWorkRecord(raw: unknown): WorkRecord | null {
  if (!isObject(raw) || (raw.version !== 1 && raw.version !== WORK_VERSION)) {
    return null;
  }
  const { id, name } = raw;
  const source = readSource(raw.source);
  if (!isString(id) || !id || !isString(name) || !source) return null;
  const thumb = isObject(raw.thumb) ? raw.thumb : null;
  return {
    version: WORK_VERSION,
    id,
    name,
    createdAt: number(raw.createdAt, 0),
    updatedAt: number(raw.updatedAt, 0),
    width: Math.max(1, number(raw.width, 1)),
    height: Math.max(1, number(raw.height, 1)),
    source,
    editedBy: orNull(raw.editedBy, isString),
    thumb:
      thumb && isString(thumb.type)
        ? {
            type: thumb.type,
            width: Math.max(1, number(thumb.width, 1)),
            height: Math.max(1, number(thumb.height, 1)),
          }
        : null,
    assets: Array.isArray(raw.assets) ? raw.assets.filter(isString) : [],
    linked: readLinks(raw.linked),
  };
}

/** Newest first: what Recent lists. */
export const byEdited = (a: { updatedAt: number }, b: { updatedAt: number }) =>
  b.updatedAt - a.updatedAt;
