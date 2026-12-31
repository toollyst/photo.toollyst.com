// Photoshop's Global Light: one light for the document, which every layer
// effect set to Use Global Light shares (drop and inner shadows' angle, a
// bevel's angle and altitude). The values stay real numbers on each layer,
// so drawing, files and reading know nothing of it: the document's light is
// kept in its layout, and each settle sets the linked values to it. Changing
// a linked angle on one layer moves the light, so all of them follow.

import { GLOBAL_LIGHT, GLOBAL_LIGHT_VALUES } from '@photo/engine';

import type { DocumentLayout, PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';

/** Where the light comes from: degrees counterclockwise from the right, and above the picture (0–90). */
export type GlobalLight = { angle: number; altitude: number };

const SWITCHES = Object.entries(GLOBAL_LIGHT_VALUES) as [
  string,
  { angle: string; altitude?: string },
][];
const PARTS = ['angle', 'altitude'] as const;

const round = (n: number) => Math.round(n * 100) / 100;

/** A light in range: the angle −180–180, the altitude 0–90. */
function sound(light: GlobalLight): GlobalLight {
  const turned = ((((light.angle + 180) % 360) + 360) % 360) - 180;
  return {
    angle: round(turned === -180 && light.angle > 0 ? 180 : turned),
    altitude: round(Math.min(90, Math.max(0, light.altitude))),
  };
}

const same = (a: GlobalLight, b: GlobalLight) =>
  a.angle === b.angle && a.altitude === b.altitude;

/** The document's light: as its layout says, else Photoshop's 120° at 30°. */
export function globalLightOf(
  photo: Pick<PhotoDocument, 'layout'>,
): GlobalLight {
  return photo.layout?.light ?? { ...GLOBAL_LIGHT };
}

/** A light as kept, when it reads and is not the one a document has anyway. */
export function lightOf(kept: unknown): Pick<DocumentLayout, 'light'> {
  if (typeof kept !== 'object' || kept === null) return {};
  const { angle, altitude } = kept as Record<string, unknown>;
  if (!Number.isFinite(angle) || !Number.isFinite(altitude)) return {};
  const light = sound({ angle: angle as number, altitude: altitude as number });
  return same(light, GLOBAL_LIGHT) ? {} : { light };
}

const linked = (step: Step) =>
  SWITCHES.some(([on]) => step.values[on] === true);

/**
 * The light an edit leaves: the layout's when the edit set it, else that
 * of a linked angle or altitude a layer's edit changed (one linked before
 * and after), else as it was.
 */
function lightAfter(before: PhotoDocument, after: PhotoDocument): GlobalLight {
  const was = globalLightOf(before);
  const set = globalLightOf(after);
  if (!same(set, was)) return set;
  const prior = new Map(before.steps.map((step) => [step.id, step]));
  for (const step of after.steps) {
    const old = prior.get(step.id);
    if (!old || old === step) continue;
    for (const [on, keys] of SWITCHES) {
      if (step.values[on] !== true || old.values[on] !== true) continue;
      let light = was;
      for (const part of PARTS) {
        const key = keys[part];
        const value = key ? step.values[key] : undefined;
        if (key && typeof value === 'number' && value !== old.values[key]) {
          light = { ...light, [part]: value };
        }
      }
      if (!same(light, was)) return sound(light);
    }
  }
  return was;
}

/**
 * The document after an edit with the effects that use the global light
 * set to it, and the light kept in its layout (left out when it is the
 * default). The same document when nothing uses it and it didn't change.
 */
export function withGlobalLight(
  before: PhotoDocument,
  after: PhotoDocument,
): PhotoDocument {
  const light = lightAfter(before, after);
  const kept = globalLightOf(after);
  if (same(light, kept) && !after.steps.some(linked)) return after;
  let changed = false;
  const steps = after.steps.map((step) => {
    let values = step.values;
    for (const [on, keys] of SWITCHES) {
      if (values[on] !== true) continue;
      for (const part of PARTS) {
        const key = keys[part];
        if (key && values[key] !== light[part]) {
          values = { ...values, [key]: light[part] };
        }
      }
    }
    if (values === step.values) return step;
    changed = true;
    return { ...step, values };
  });
  if (!changed && same(light, kept)) return after;
  const { light: _old, ...rest } = after.layout ?? {};
  const layout = same(light, GLOBAL_LIGHT) ? rest : { ...rest, light };
  const { layout: _layout, ...others } = after;
  return {
    ...others,
    steps: changed ? steps : after.steps,
    ...(Object.keys(layout).length ? { layout } : {}),
  };
}

/**
 * Photoshop's Layer › Layer Style › Global Light: where the document's
 * light comes from, every effect using it turned with it. One undo (a dial
 * dragged is one too); null when it is so already.
 */
export function setGlobalLight(
  photo: PhotoDocument,
  change: Partial<GlobalLight>,
): Edit<GlobalLight> | null {
  const was = globalLightOf(photo);
  const light = sound({
    angle: change.angle ?? was.angle,
    altitude: change.altitude ?? was.altitude,
  });
  if (same(light, was)) return null;
  const { light: _old, ...rest } = photo.layout ?? {};
  const next = withGlobalLight(photo, {
    ...photo,
    layout: same(light, GLOBAL_LIGHT) ? rest : { ...rest, light },
  });
  return {
    label: 'Global light',
    steps: next.steps,
    selection: photo.selection,
    layout: next.layout ?? {},
    key: 'global-light',
    result: light,
  };
}
