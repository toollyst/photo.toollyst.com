import {
  type FileMetadata,
  isAnswerKey,
  readAnswers,
  readInfo,
  readMerged,
} from '@photo/doc';

import { readAssetPart } from '../../../shared/lib/asset-part';
import {
  type AssetLink,
  WORK_VERSION,
  type WorkHistory,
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
  if (value.kind === 'made') {
    const { asset, merged } = value;
    return isString(asset)
      ? { kind: 'made', asset, merged: readMerged(merged) }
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
    ...(value.project === true && isString(value.inProject) && value.inProject
      ? { inProject: value.inProject }
      : {}),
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

/** What a file said, as kept: only what is one of its fields. */
function readFileFacts(value: unknown): FileMetadata | null {
  if (!isObject(value)) return null;
  const facts: FileMetadata = {};
  for (const key of [
    'camera',
    'lens',
    'taken',
    'title',
    'caption',
    'creator',
    'copyright',
  ] as const) {
    if (isString(value[key])) facts[key] = value[key];
  }
  for (const key of [
    'focalLength',
    'focal35',
    'iso',
    'shutter',
    'aperture',
    'zone',
  ] as const) {
    if (isNumber(value[key])) facts[key] = value[key];
  }
  const { gps, keywords } = value;
  if (isObject(gps) && isNumber(gps.latitude) && isNumber(gps.longitude)) {
    facts.gps = { latitude: gps.latitude, longitude: gps.longitude };
  }
  if (Array.isArray(keywords)) facts.keywords = keywords.filter(isString);
  return facts;
}

const strings = (raw: unknown) =>
  Array.isArray(raw) ? raw.filter(isString) : [];

function readHistory({
  files,
  past,
  cut,
}: Record<string, unknown>): WorkHistory {
  const its = isObject(past) ? past : {};
  return {
    // Names of the app's own, and none that leads out of the folder.
    files: strings(files).filter((name) => /^[\w-]+$/.test(name)),
    past: {
      assets: strings(its.assets),
      answers: strings(its.answers).filter(isAnswerKey),
    },
    ...(cut === true ? { cut } : {}),
  };
}

const readKept = (raw: Record<string, unknown>): WorkRecord['answers'] => ({
  ...readAnswers(raw),
  files: Array.isArray(raw.files) ? raw.files.filter(isAnswerKey) : [],
  ...(typeof raw.of === 'string' ? { of: raw.of } : {}),
});

/**
 * A kept work record as this version reads it, or null when it is not one
 * (damaged, or written by another version: skipped, never overwritten
 * here). Only this version's layout reads: nothing was released before it.
 */
export function readWorkRecord(raw: unknown): WorkRecord | null {
  if (!isObject(raw) || raw.version !== WORK_VERSION) return null;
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
    edited: raw.edited === true,
    ...(raw.unopened === true ? { unopened: true as const } : {}),
    info: readInfo(raw.info),
    file: readFileFacts(raw.file),
    ...(isNumber(raw.bits) && raw.bits > 8 && raw.bits <= 32
      ? { bits: raw.bits }
      : {}),
    ...(isNumber(raw.otherSince) ? { otherSince: raw.otherSince } : {}),
    ...(isObject(raw.answers) ? { answers: readKept(raw.answers) } : {}),
    ...(isObject(raw.history) ? { history: readHistory(raw.history) } : {}),
  };
}

/** Newest first: what Recent lists. */
export const byEdited = (a: { updatedAt: number }, b: { updatedAt: number }) =>
  b.updatedAt - a.updatedAt;
