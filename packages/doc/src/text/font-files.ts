import {
  changeVariations,
  FILE_FONT,
  fileFontAsset,
  LOCAL_FONT,
  parseVariations,
  variationsText,
} from '@photo/engine';
import type { FontFile, PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { editStepProps } from '../edits';
import { documentAssets } from '../retouch/bake';
import { styleText } from './text-style';

/*
 * Font files a photo holds, as Photoshop and Illustrator use any font the
 * person has: a .ttf, .otf or .woff kept as an asset (the work refers to
 * the person's file), named in the document's library, and set on text as
 * `a:<its id>`. Text in one draws, outlines, takes OpenType features and
 * exports as vectors as a Google font does.
 */

/** The font files a photo holds. */
export const fontFilesOf = (photo: PhotoDocument): FontFile[] =>
  photo.library?.fonts ?? [];

/** A font file's value for a text's `font` (or a run's). */
export const fontFileValue = (id: string) => `${FILE_FONT}${id}`;

/** The font file a font value names, when the photo holds it. */
export const fontFileOf = (
  photo: PhotoDocument,
  font: unknown,
): FontFile | null => {
  const id = fileFontAsset(font);
  return id
    ? (fontFilesOf(photo).find((each) => each.id === id) ?? null)
    : null;
};

/** Holds a font file (its asset `id`); null when the photo holds it already. */
export function addFontFile(
  photo: PhotoDocument,
  font: FontFile,
): Edit<string> | null {
  const fonts = fontFilesOf(photo);
  if (!font.id || fonts.some((each) => each.id === font.id)) return null;
  const name =
    font.name.trim() ||
    [font.family, font.style].filter(Boolean).join(' ') ||
    'Font';
  return {
    label: 'Add font',
    steps: photo.steps,
    selection: photo.selection,
    library: {
      ...photo.library,
      fonts: [...fonts, { ...font, name }],
    },
    result: fontFileValue(font.id),
  };
}

/** Lets a font file go; null when it isn't held, or text still uses it. */
export function removeFontFile(photo: PhotoDocument, id: string): Edit | null {
  const fonts = fontFilesOf(photo);
  if (!fonts.some((each) => each.id === id)) return null;
  // Set on text, in a style or a comp (holding it alone isn't a use).
  const others = fonts.filter((each) => each.id !== id);
  if (
    documentAssets({
      ...photo,
      library: { ...photo.library, fonts: others },
    }).includes(id)
  ) {
    return null;
  }
  return {
    label: 'Remove font',
    steps: photo.steps,
    selection: photo.selection,
    library: {
      ...photo.library,
      fonts: fonts.filter((each) => each.id !== id),
    },
    result: undefined,
  };
}

/** An installed font's value for a text's `font`, by its PostScript name (nothing of it is kept). */
export const installedFontValue = (name: string) => `${LOCAL_FONT}${name}`;

/**
 * Sets a text in a font installed on the device (Photoshop's font menu):
 * only its name is kept, and a device without it draws the fallback.
 * Null for a step that isn't text, or a font it has already.
 */
export function setInstalledFont(
  photo: PhotoDocument,
  stepId: string,
  name: string,
): Edit | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const value = installedFontValue(name);
  if (step?.toolId !== 'layer:text' || !name || step.values.font === value) {
    return null;
  }
  const made = editStepProps(photo, stepId, [['layer.font', value]]);
  return made && { ...made, label: 'Font' };
}

/**
 * A variable font's axes on text (Photoshop's and Illustrator's variable
 * font sliders): each number sets that axis (in the axis's own units, as
 * `fontAxes` lists them), null takes it off. On the whole layer, or on
 * `ranges` of its letters (from the layer's axes). One Undo; null when
 * nothing changes.
 */
export function setFontVariations(
  photo: PhotoDocument,
  stepId: string,
  change: Record<string, number | null>,
  ranges?: { start: number; end: number }[],
): Edit<true | undefined> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  if (step?.toolId !== 'layer:text') return null;
  const now = String(step.values.variations ?? '');
  const next = variationsText(changeVariations(parseVariations(now), change));
  if (ranges?.length) {
    const made = styleText(photo, stepId, ranges, { variations: next });
    return made && { ...made, label: 'Variable font' };
  }
  if (next === now) return null;
  const made = editStepProps(photo, stepId, [['layer.variations', next]]);
  return made && { ...made, label: 'Variable font' };
}
