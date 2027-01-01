import type { PhotoDocument, SavedView } from '../document';
import type { Edit } from '../edit';
import { withLayout } from './guides';

/*
 * Views kept by name (Illustrator's New View): how close, what is in the
 * middle, turned and mirrored how far. In the canvas's pixels, so the same
 * part is there after a crop; never drawn in the photo. Pure.
 */

export const viewsOf = (
  photo: Pick<PhotoDocument, 'layout'>,
): readonly SavedView[] => photo.layout?.views ?? [];

function withViews<R>(
  photo: PhotoDocument,
  label: string,
  views: readonly SavedView[],
  result: R,
): Edit<R> | null {
  const { views: _old, ...rest } = photo.layout ?? {};
  return withLayout(
    photo,
    label,
    views.length ? { ...rest, views: [...views] } : rest,
    result,
  );
}

const named = (name: string, fallback: string) => name.trim() || fallback;

/** "View 3": one no view has yet. */
function freeName(views: readonly SavedView[]): string {
  const taken = new Set(views.map(({ name }) => name));
  let number = views.length + 1;
  while (taken.has(`View ${number}`)) number += 1;
  return `View ${number}`;
}

/** Keeps a view; its id. */
export function saveView(
  photo: PhotoDocument,
  { name = '', ...view }: Omit<SavedView, 'id' | 'name'> & { name?: string },
): Edit<string> | null {
  const views = viewsOf(photo);
  const id = crypto.randomUUID();
  return withViews(
    photo,
    'Save view',
    [...views, { id, name: named(name, freeName(views)), ...view }],
    id,
  );
}

/** Another name for a view; one left empty stays as it was. */
export function renameView(
  photo: PhotoDocument,
  id: string,
  name: string,
): Edit<true> | null {
  const views = viewsOf(photo);
  const now = views.find((view) => view.id === id);
  const next = now && named(name, now.name);
  if (!now || next === now.name) return null;
  return withViews(
    photo,
    'Rename view',
    views.map((view) => (view === now ? { ...view, name: next ?? '' } : view)),
    true,
  );
}

export function removeView(
  photo: PhotoDocument,
  id: string,
): Edit<true> | null {
  const views = viewsOf(photo);
  const rest = views.filter((view) => view.id !== id);
  return rest.length === views.length
    ? null
    : withViews(photo, 'Remove view', rest, true);
}
