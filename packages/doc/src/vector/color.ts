import {
  type CmykSetup,
  type ColorSettings,
  colorSettingsOf,
  type Intent,
  type PressProfile,
} from '@photo/engine';
import { withLayout } from '../canvas/guides';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';

/*
 * A document's color management (Photoshop's Edit › Color Settings, View ›
 * Proof Setup and Proof Colors): the press it is separated for (Custom
 * CMYK, or a printer's own profile), how colors
 * go there and how the proof shows it. Kept in the layout, undone like it.
 */

/** What to change: a value sets it, null puts back the default, left out stays. */
export type ColorChange = {
  cmyk?: Partial<{ [K in keyof CmykSetup]: CmykSetup[K] | null }> | null;
  /** A printer's own profile (`pressAsset`), in place of the Custom CMYK press; null takes it away. */
  press?: PressProfile | null;
  intent?: Intent | null;
  blackPoint?: boolean | null;
  proof?: { paper?: boolean | null; ink?: boolean | null } | null;
  overprintBlack?: boolean | null;
  /** mm. */
  trap?: number | null;
};

/** The document's color settings, as kept (defaults left out). */
export const colorSettings = (photo: PhotoDocument): ColorSettings =>
  photo.layout?.color ?? {};

const merged = <T extends object>(
  now: T | undefined,
  change: Partial<Record<keyof T, unknown>> | null | undefined,
): T | undefined => {
  if (change === null) return undefined;
  if (change === undefined) return now;
  const out: Record<string, unknown> = { ...now };
  for (const [key, value] of Object.entries(change)) {
    if (value === null) delete out[key];
    else if (value !== undefined) out[key] = value;
  }
  return out as T;
};

/** Changes the color settings; one undo. Null when nothing changes. */
export function setColorSettings(
  photo: PhotoDocument,
  change: ColorChange,
): Edit<ColorSettings> | null {
  const now = colorSettings(photo);
  const next: ColorSettings = {
    cmyk: merged(now.cmyk, change.cmyk),
    press: change.press === undefined ? now.press : (change.press ?? undefined),
    intent:
      change.intent === undefined ? now.intent : (change.intent ?? undefined),
    blackPoint:
      change.blackPoint === undefined
        ? now.blackPoint
        : (change.blackPoint ?? undefined),
    proof: merged(now.proof, change.proof),
    overprintBlack:
      change.overprintBlack === undefined
        ? now.overprintBlack
        : (change.overprintBlack ?? undefined),
    trap: change.trap === undefined ? now.trap : (change.trap ?? undefined),
  };
  const color = colorSettingsOf(next);
  const layout = { ...photo.layout };
  if (color) layout.color = color;
  else delete layout.color;
  return withLayout(photo, 'Color settings', layout, color ?? {});
}
