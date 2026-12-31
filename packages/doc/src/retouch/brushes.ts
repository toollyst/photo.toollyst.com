import { type Brush, normalizeBrush } from '@photo/engine';
import { sliceRender } from '../canvas/slice-files';
import type {
  DocumentLibrary,
  NamedStyle,
  PhotoDocument,
  Step,
} from '../document';
import type { Edit } from '../edit';
import { zoneSpans } from '../read';

/*
 * Brush presets (Photoshop's Brushes panel and Edit › Define Brush Preset):
 * brushes kept by name in the photo's library, a sampled tip among their
 * settings, to paint with again. Defining one draws a layer alone, or the
 * selected part of what shows, on white (`brushTipRender`); the window
 * makes the tip of it (`tipFromPixels`) and keeps it (`saveBrush`).
 */

export type BrushPreset = NamedStyle<Brush>;

/** The brush presets a photo keeps. */
export const brushesOf = (photo: Pick<PhotoDocument, 'library'>) =>
  photo.library?.brushes ?? [];

const withBrushes = (
  photo: PhotoDocument,
  brushes: BrushPreset[],
): DocumentLibrary => ({ ...photo.library, brushes });

/**
 * A brush kept by name: a new one, or the one with `id` made this. The
 * result is its id; null when `id` is not one.
 */
export function saveBrush(
  photo: PhotoDocument,
  { id, name, brush }: { id?: string; name?: string; brush: Brush },
): Edit<string> | null {
  const style = normalizeBrush(brush) ?? {};
  const list = brushesOf(photo);
  const was = id ? list.find((each) => each.id === id) : undefined;
  if (id && !was) return null;
  const kept: BrushPreset = {
    id: was?.id ?? crypto.randomUUID(),
    name: name || was?.name || `Brush ${list.length + 1}`,
    style,
  };
  return {
    label: was ? 'Change brush' : 'Define brush',
    steps: photo.steps,
    selection: photo.selection,
    library: withBrushes(
      photo,
      was
        ? list.map((each) => (each.id === kept.id ? kept : each))
        : [...list, kept],
    ),
    result: kept.id,
  };
}

/** The brush with `id` taken out of the photo's library; null when it isn't there. */
export function removeBrush(
  photo: PhotoDocument,
  id: string,
): Edit<string> | null {
  const list = brushesOf(photo);
  if (!list.some((each) => each.id === id)) return null;
  return {
    label: 'Delete brush',
    steps: photo.steps,
    selection: photo.selection,
    library: withBrushes(
      photo,
      list.filter((each) => each.id !== id),
    ),
    result: id,
  };
}

/** A kept brush by its id or name, or null. */
export function brushPreset(
  photo: Pick<PhotoDocument, 'library'>,
  idOrName: string,
): BrushPreset | null {
  const list = brushesOf(photo);
  return (
    list.find((each) => each.id === idOrName) ??
    list.find((each) => each.name === idOrName) ??
    null
  );
}

/**
 * What a brush tip is made of, drawn apart from the photo on white: layer
 * `from` alone (shown even when hidden, with the layers it is on, as an
 * asset slice draws it), or what shows, only inside the selection when
 * there is one. Null when `from` is not a layer of the photo.
 */
export function brushTipRender(
  photo: PhotoDocument,
  from?: string,
): Pick<PhotoDocument, 'steps' | 'groups'> | null {
  if (
    from &&
    !photo.groups[from] &&
    !photo.steps.some((step) => step.id === from)
  ) {
    return null;
  }
  const drawn = sliceRender(photo, from ? { alone: from } : {});
  const start = zoneSpans(photo).canvas[1];
  const white = (values: Record<string, unknown>, id: string): Step => ({
    id,
    enabled: true,
    toolId: 'layer:fill',
    values: { color: '#ffffff', ...values },
  });
  return {
    groups: drawn.groups,
    steps: [
      ...drawn.steps.slice(0, start),
      // Under the layer alone, white.
      ...(from ? [white({}, 'brush:white')] : []),
      ...drawn.steps.slice(start, -1),
      // Outside the selection, white: no paint.
      ...(!from && photo.area
        ? [
            white(
              {
                mask: 'area',
                maskSelection: photo.area,
                maskInvert: true,
                // Cut where the selection is: its softness is its own.
                maskFeather: 0,
              },
              'brush:outside',
            ),
          ]
        : []),
      ...drawn.steps.slice(-1),
    ],
  };
}
