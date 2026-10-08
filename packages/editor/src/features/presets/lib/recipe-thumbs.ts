import type { PresetStep } from '@photo/engine';
import { useEffect, useState } from 'react';

import { type Photo, renderSteps } from '../../../entities/photo';

/*
 * Each recipe, previewed on the user's own photo: rendered once on a small
 * copy of it, one recipe at a time, and kept for the page's life. Quick's
 * recipe strip and the looks sheet show them.
 */

const SIDE = 320;
const copies = new Map<string, Promise<Blob>>();
const thumbs = new Map<string, Promise<string>>();

/** What a preview is made from: a recipe's id and its steps. */
export type ThumbRecipe = { id: string; steps: PresetStep[] };

async function smallCopy(photo: Photo): Promise<Blob> {
  const bitmap = await createImageBitmap(photo.source.blob);
  const scale = Math.min(1, SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return canvas.convertToBlob({ type: 'image/png' });
}

function thumb(photo: Photo, recipe: ThumbRecipe): Promise<string> {
  const key = `${photo.id}:${recipe.id}:${JSON.stringify(recipe.steps)}`;
  let url = thumbs.get(key);
  if (!url) {
    let copy = copies.get(photo.id);
    if (!copy) {
      copy = smallCopy(photo);
      copies.set(photo.id, copy);
    }
    url = copy
      .then((source) =>
        renderSteps(`quick:${photo.id}:${recipe.id}`, source, recipe.steps),
      )
      .then((blob) => URL.createObjectURL(blob));
    thumbs.set(key, url);
    url.catch(() => thumbs.delete(key));
  }
  return url;
}

export type RecipeThumb = { url?: string; failed?: boolean };

/** The recipe on this photo, once rendered. `null` renders nothing. */
export function useRecipeThumb(
  photo: Photo,
  recipe: ThumbRecipe | null,
): RecipeThumb {
  const [state, setState] = useState<RecipeThumb & { key?: string }>({});
  const key = recipe ? `${photo.id}:${recipe.id}` : '';
  useEffect(() => {
    if (!recipe) return;
    let live = true;
    thumb(photo, recipe).then(
      (url) => live && setState({ url, key }),
      () => live && setState({ failed: true, key }),
    );
    return () => {
      live = false;
    };
  }, [photo, recipe, key]);
  return state.key === key ? state : {};
}
