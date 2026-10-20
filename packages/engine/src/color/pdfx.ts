import type { PdfX } from '../render/export/pdf-file';
import { writeIcc } from './icc-file';
import { srgbProfile } from './profiles';
import { type ColorSettings, pressProfile } from './settings';

/*
 * What a PDF/X file needs from the document's color settings: the press
 * (`layout.color`'s, or the default) as its output intent, and sRGB's
 * profile for the colors in it (X-4's), as Illustrator's and InDesign's
 * "PDF/X-4" and "PDF/X-1a" presets write them. Pure, but for the made
 * time and the id.
 */

let srgb: Uint8Array | null = null;

/**
 * The PDF/X setup of a file titled `title`, for the settings' press: X-4
 * unless `version` says X-1a, with `bleed` (the picture's pixels each
 * side) when there is one.
 */
export function pdfxFor(
  settings: ColorSettings | undefined,
  title: string,
  made = Date.now(),
  { version, bleed }: Pick<PdfX, 'version' | 'bleed'> = {},
): PdfX {
  const press = pressProfile(settings);
  srgb ??= writeIcc(srgbProfile().spec);
  const id = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return {
    press: writeIcc(press.spec),
    channels: press.spec.model === 'cmyk' ? 4 : 3,
    condition: press.spec.name,
    rgb: srgb,
    title,
    made,
    id,
    ...(version === 'X-1a' ? { version } : {}),
    ...(bleed && bleed > 0 ? { bleed } : {}),
  };
}
