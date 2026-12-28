import {
  DEFAULT_EXPORT,
  EXPORT_PRESETS,
  type ExportPreset,
  type ExportSettings,
  type KeptLogo,
  normalizeExportSettings,
  withKeptLogo,
} from '@photo/doc';

import {
  addAsset,
  assetBlob,
  computedPhoto,
  LayersNotDrawn,
  notDrawn,
  outputOf,
  renderSteps,
  usePhotoStore,
} from '../../../entities/photo';
import { files, settings } from '../../../shared/platform';

/*
 * Export presets, as Lightroom's: the ones the app comes with, then the
 * person's own, kept on this device by name; and the settings of the last
 * export, for Export with Previous. A device that keeps nothing still has
 * the built-in ones.
 *
 * A picture watermark names an open photo; kept settings name the logo
 * itself, kept with them, as Lightroom keeps a watermark's file, so a
 * preset still marks photos once that photo is closed:
 *   toollyst:export-presets          (settings) the person's presets, by
 *                                    name: what listing reads
 *   toollyst:export-last             (settings) the last export's
 *   export-presets/logos/<sha-256>   (file store) a logo they name, as a
 *                                    PNG, under its bytes' hash: one file
 *                                    however many name it
 * A logo is written before the settings that name it, so they only name
 * it once it is there; a logo nothing names any more is let go.
 */

const PRESETS = 'toollyst:export-presets';
const LAST = 'toollyst:export-last';
// Not `library/`: that is the works' and goes with them when Recent is
// turned off.
const logoPath = (id: string) => `export-presets/logos/${id}`;

const reason = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

function ownPresets(): ExportPreset[] {
  try {
    const kept = JSON.parse(settings().get(PRESETS) ?? '[]') as unknown;
    if (!Array.isArray(kept)) return [];
    return kept.flatMap((entry) =>
      entry && typeof entry.name === 'string' && entry.name.trim()
        ? [
            {
              name: entry.name.trim(),
              settings: normalizeExportSettings(entry.settings),
            },
          ]
        : [],
    );
  } catch {
    return [];
  }
}

/** The last export's settings as kept; null when none are. */
function keptLast(): ExportSettings | null {
  try {
    const kept = settings().get(LAST);
    return kept ? normalizeExportSettings(JSON.parse(kept)) : null;
  } catch {
    return null;
  }
}

/** The logos these settings name. */
const logosOf = (kept: readonly (ExportSettings | null)[]) =>
  new Set(kept.flatMap((each) => each?.watermark?.logo?.id ?? []));

/** One change of what is kept at a time, each on the one before it. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.catch(() => {});
  return run;
}

async function sha256(blob: Blob) {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * An open photo's finished picture as a logo to keep: a PNG (made from
 * its file when that is another kind) under its bytes' hash, its size.
 * Throws when one of its layers couldn't be drawn: the kept logo would be
 * without it from then on, with nothing left to say so.
 */
async function logoOfPhoto(photoId: string) {
  if (!usePhotoStore.getState().photos[photoId]) {
    throw new Error('The watermark’s picture is not open.');
  }
  const { photo, results } = await computedPhoto(photoId);
  const lost = notDrawn(photoId);
  if (lost.length) throw new LayersNotDrawn(lost);
  const output = outputOf(photo, results);
  const blob =
    output.blob.type === 'image/png'
      ? output.blob
      : await renderSteps(`logo:${photoId}`, output.blob, [
          {
            toolId: 'layer:encode',
            values: { mode: 'quality', format: 'image/png' },
          },
        ]);
  const logo: KeptLogo = {
    id: await sha256(blob),
    width: output.width,
    height: output.height,
  };
  return { logo, blob };
}

/** A logo drawn from a file that says no size (an SVG): sharp at any watermark's. */
const DRAWN_WIDTH = 2000;

/**
 * A picture file as a logo: a PNG of it in this window, kept with the
 * settings that name it once they are. Throws when it is no picture.
 */
export async function logoOfFile(file: Blob): Promise<KeptLogo> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const isDrawn = file.type === 'image/svg+xml';
    const scale = isDrawn ? DRAWN_WIDTH / Math.max(1, image.naturalWidth) : 1;
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext('2d')?.drawImage(image, 0, 0, width, height);
    const blob = await canvas.convertToBlob();
    const id = await sha256(blob);
    if (!assetBlob(id)) addAsset(blob, id);
    return { id, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A logo to write: its id and file. */
type Fresh = { id: string; blob: Blob } | null;

/**
 * Settings as they are kept: a picture watermark as its logo, with the
 * logo's file when it isn't kept yet. Throws, saying why, when the
 * picture isn't open or the settings name a logo that isn't kept.
 */
async function keepable(
  value: ExportSettings,
  kept: ReadonlySet<string>,
): Promise<{ settings: ExportSettings; fresh: Fresh }> {
  const mark = value.watermark;
  if (mark?.picture) {
    const { logo, blob } = await logoOfPhoto(mark.picture);
    return {
      settings: withKeptLogo(value, logo),
      fresh: kept.has(logo.id) ? null : { id: logo.id, blob },
    };
  }
  if (mark?.logo && !kept.has(mark.logo.id)) {
    // One just picked from a file, or whose preset was deleted just now.
    const { id } = mark.logo;
    const blob = assetBlob(id);
    if (!blob) {
      throw new Error('the watermark’s logo isn’t kept on this device.');
    }
    return { settings: value, fresh: { id, blob } };
  }
  return { settings: value, fresh: null };
}

/**
 * Writes a fresh logo, then the settings that name it (`write`); when
 * either fails, takes the logo back off and throws. Then lets go of the
 * logos `before` named that `after` doesn't.
 */
async function commit(
  fresh: Fresh,
  write: () => void,
  before: ReadonlySet<string>,
  after: ReadonlySet<string>,
) {
  try {
    if (fresh) await files().write(logoPath(fresh.id), fresh.blob);
    write();
  } catch (error) {
    if (fresh) {
      await files()
        .remove(logoPath(fresh.id))
        .catch(() => {});
    }
    throw error;
  }
  for (const id of before) {
    if (!after.has(id))
      await files()
        .remove(logoPath(id))
        .catch(() => {});
  }
}

/** Every preset: the built-in ones (`builtIn`), then the person's, by name. */
export function exportPresets(): (ExportPreset & { builtIn: boolean })[] {
  return [
    ...EXPORT_PRESETS.map((preset) => ({ ...preset, builtIn: true })),
    ...ownPresets().map((preset) => ({ ...preset, builtIn: false })),
  ];
}

/** The preset with this name (ignoring case); null when there is none. */
export function exportPreset(name: string): ExportPreset | null {
  const key = name.trim().toLowerCase();
  return (
    exportPresets().find((preset) => preset.name.toLowerCase() === key) ?? null
  );
}

/**
 * Keeps settings as a preset of the person's, in place of one of theirs
 * with the same name, a picture watermark's logo kept with it. False when
 * the name is a built-in one's or empty. Throws, saying why, when it
 * can't keep it all, and keeps the presets as they were.
 */
export async function saveExportPreset(
  name: string,
  value: ExportSettings,
): Promise<boolean> {
  // As long as given (RT-139; was cut at 60).
  const clean = name.trim();
  const key = clean.toLowerCase();
  if (
    !clean ||
    EXPORT_PRESETS.some((preset) => preset.name.toLowerCase() === key)
  ) {
    return false;
  }
  return inTurn(async () => {
    const presets = ownPresets();
    const last = keptLast();
    const before = logosOf([...presets.map((each) => each.settings), last]);
    try {
      const made = await keepable(value, before);
      const next = [
        ...presets.filter((preset) => preset.name.toLowerCase() !== key),
        { name: clean, settings: made.settings },
      ];
      await commit(
        made.fresh,
        () => settings().set(PRESETS, JSON.stringify(next)),
        before,
        logosOf([...next.map((each) => each.settings), last]),
      );
    } catch (error) {
      throw new Error(`Couldn’t save the preset: ${reason(error)}`);
    }
    return true;
  });
}

/**
 * Forgets a preset of the person's, and its logo when nothing else names
 * it; false when there is none by that name. Throws, saying why, when the
 * device can't change them.
 */
export function removeExportPreset(name: string): Promise<boolean> {
  const key = name.trim().toLowerCase();
  return inTurn(async () => {
    const presets = ownPresets();
    const last = keptLast();
    const left = presets.filter((preset) => preset.name.toLowerCase() !== key);
    if (left.length === presets.length) return false;
    try {
      await commit(
        null,
        () => settings().set(PRESETS, JSON.stringify(left)),
        logosOf([...presets.map((each) => each.settings), last]),
        logosOf([...left.map((each) => each.settings), last]),
      );
    } catch (error) {
      throw new Error(`Couldn’t change the presets: ${reason(error)}`);
    }
    return true;
  });
}

/** Whether an export was made on this device, whose settings are kept. */
export const hasExported = () => keptLast() !== null;

/** The settings of the last export on this device, or the defaults. */
export function lastExportSettings(): ExportSettings {
  return keptLast() ?? DEFAULT_EXPORT;
}

/**
 * Remembers settings as the last export's, a picture watermark's logo
 * kept with them. When they can't be kept whole, the last export's stay
 * as they were.
 */
export function rememberExportSettings(value: ExportSettings): Promise<void> {
  return inTurn(async () => {
    const presets = ownPresets().map((each) => each.settings);
    const before = logosOf([...presets, keptLast()]);
    try {
      const made = await keepable(value, before);
      await commit(
        made.fresh,
        () => settings().set(LAST, JSON.stringify(made.settings)),
        before,
        logosOf([...presets, made.settings]),
      );
    } catch {
      // A device that keeps nothing exports with the defaults next time.
    }
  });
}

/**
 * Hands a kept logo to the render as an asset under its id, for an
 * export's watermark to draw. Throws when it isn't kept any more.
 */
export async function bringKeptLogo(logo: KeptLogo) {
  if (assetBlob(logo.id)) return;
  const file = await files()
    .read(logoPath(logo.id))
    .catch(() => null);
  if (!file) {
    throw new Error('The watermark’s logo isn’t kept on this device any more.');
  }
  addAsset(new Blob([file], { type: 'image/png' }), logo.id);
}
