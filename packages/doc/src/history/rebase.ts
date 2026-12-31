import { stableStringify } from '@photo/engine';

import { drawnOf } from '../area/area-kept';
import type { PhotoDocument } from '../document';
import { KEPT, type KeptKey, keptOf, sameSteps } from '../edit';

/*
 * A draft (an agent's proposal) is made on the document as it was; the
 * person may change it meanwhile. Brought onto the document as it is now,
 * the draft's changes come in and the person's stay: a proposal is
 * accepted without undoing anything (RT-111).
 */

/** The parts of a document beside its layers a draft may change; the pictures of its selections go by those (`drawn`). */
const PARTS = ['area', ...KEPT.filter((key) => key !== 'drawn')] as readonly (
  | 'area'
  | Exclude<KeptKey, 'drawn'>
)[];
type Part = (typeof PARTS)[number];

/** A part as compared: one that holds nothing is none. */
const partOf = (document: PhotoDocument, part: Part): unknown =>
  part === 'area'
    ? (document.area ?? null)
    : ((keptOf(document) as Record<string, unknown>)[part] ?? null);

const same = (a: unknown, b: unknown) =>
  stableStringify(a) === stableStringify(b);

/**
 * `draft`, made on `base`, brought onto `now`: its layers, and of the parts
 * beside them (the area, saved channels, library, layout, comps, variables)
 * and the selection, those it changed; the rest as they are now. Null when
 * it no longer stands: the layers changed since, or a part the draft
 * changed changed under it too.
 */
export function rebaseDraft(
  base: PhotoDocument,
  draft: PhotoDocument,
  now: PhotoDocument,
): PhotoDocument | null {
  if (!sameSteps(base, now)) return null;
  const merged: Record<string, unknown> = { ...draft };
  for (const part of PARTS) {
    const drafted = partOf(draft, part);
    const was = partOf(base, part);
    const is = partOf(now, part);
    if (same(drafted, was)) {
      if (is === null) delete merged[part];
      else merged[part] = is;
    } else if (!same(is, was)) {
      return null;
    }
  }
  merged.selection = same(draft.selection, base.selection)
    ? now.selection
    : draft.selection;
  const made = merged as PhotoDocument;
  const { drawn: _, ...rest } = made;
  const drawn = drawnOf(made, [...(draft.drawn ?? []), ...(now.drawn ?? [])]);
  return drawn.length ? { ...rest, drawn } : rest;
}
