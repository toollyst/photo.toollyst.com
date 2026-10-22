import { type InfoChange, readInfo, uniqueKeywords } from './library';

/*
 * Lightroom's metadata presets: what is often said about photos (creator,
 * copyright, a caption, keywords, stars, a label) kept by name, said of
 * many photos at once or as they are imported. Its keywords are added to
 * the photo's; its texts, stars and label are set. Kept by the editor on
 * this device; pure.
 */

/** A metadata preset: its name and what it says. */
export type MetadataPreset = { name: string; change: InfoChange };

/** The longest preset name. */
export const MAX_METADATA_PRESET_NAME = 60;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * What a preset says, as kept: stars, label, title, caption, creator,
 * copyright as a photo keeps them, and keywords to add. Null when it says
 * nothing.
 */
export function presetChange(raw: unknown): InfoChange | null {
  if (!isObject(raw)) return null;
  const info = readInfo({ ...raw, keywords: [] });
  const change: InfoChange = {};
  if (info.rating) change.rating = info.rating;
  if (info.label) change.label = info.label;
  for (const key of ['title', 'caption', 'creator', 'copyright'] as const) {
    if (info[key]) change[key] = info[key];
  }
  const words = [
    ...(Array.isArray(raw.keywords) ? raw.keywords : []),
    ...(Array.isArray(raw.addKeywords) ? raw.addKeywords : []),
  ].filter((each): each is string => typeof each === 'string');
  const keywords = uniqueKeywords(words);
  if (keywords.length) change.addKeywords = keywords;
  return Object.keys(change).length ? change : null;
}

/** A preset as kept, read back; null when it has no name or says nothing. */
export function readMetadataPreset(raw: unknown): MetadataPreset | null {
  if (!isObject(raw) || typeof raw.name !== 'string') return null;
  const name = raw.name.trim().slice(0, MAX_METADATA_PRESET_NAME);
  const change = presetChange(raw.change);
  return name && change ? { name, change } : null;
}

/** The presets with this one in place of any by its name (ignoring case), or after them. */
export function withMetadataPreset(
  presets: readonly MetadataPreset[],
  preset: MetadataPreset,
): MetadataPreset[] {
  const key = preset.name.toLowerCase();
  const at = presets.findIndex((each) => each.name.toLowerCase() === key);
  if (at < 0) return [...presets, preset];
  return presets.map((each, index) => (index === at ? preset : each));
}

/** The presets without the one by this name; null when there is none. */
export function withoutMetadataPreset(
  presets: readonly MetadataPreset[],
  name: string,
): MetadataPreset[] | null {
  const key = name.trim().toLowerCase();
  const left = presets.filter((each) => each.name.toLowerCase() !== key);
  return left.length === presets.length ? null : left;
}
