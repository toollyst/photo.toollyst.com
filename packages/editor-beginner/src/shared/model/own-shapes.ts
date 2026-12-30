import { type CustomShapePreset, defineCustomShape } from '@photo/doc';
import {
  keepInSharedLibrary,
  layerFrame,
  type Photo,
  removeFromSharedLibrary,
  sharedLibrary,
  sharedLibraryItems,
  translate,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

/*
 * The person's own shapes, on this device and the same for every photo: an
 * outline kept by a name, to add again anywhere at any size.
 */

export const useOwnShapes = create<{
  /** In the order kept; none until they are read. */
  shapes: readonly CustomShapePreset[];
}>(() => ({ shapes: [] }));

export async function readOwnShapes() {
  const entries = await sharedLibrary();
  const ids = entries.flatMap(({ kind, id }) => (kind === 'shapes' ? id : []));
  const shapes = ids.length
    ? ((await sharedLibraryItems(ids)).items.shapes ?? [])
    : [];
  useOwnShapes.setState({ shapes });
}

/** Whether layers have an outline to keep. */
export const isShapely = (photo: Photo, ids: readonly string[]) =>
  !!defineCustomShape(photo, { ids }, layerFrame(photo));

const couldnt = (error: unknown) => {
  console.warn(error);
  toast.add({
    type: 'error',
    title: translate('The shape couldn’t be kept'),
    description: error instanceof Error ? error.message : undefined,
  });
};

async function keep(shape: CustomShapePreset) {
  await keepInSharedLibrary({ shapes: [shape] });
  await readOwnShapes();
}

/** Keeps the outline of layers as one of the person's shapes, by `name`, or one like it that is free. */
export async function keepShape(
  photo: Photo,
  ids: readonly string[],
  name: string,
) {
  const made = defineCustomShape(photo, { ids }, layerFrame(photo));
  const shape = made?.library?.shapes?.find(({ id }) => id === made.result);
  if (!shape) return;
  try {
    await readOwnShapes();
    const taken = new Set(useOwnShapes.getState().shapes.map((s) => s.name));
    let free = name;
    for (let n = 2; taken.has(free); n++) free = `${name} ${n}`;
    await keep({ ...shape, name: free });
    toast.add({
      type: 'success',
      title: translate('{name} is among your shapes', { name: free }),
      description: translate('Add has it, with the other shapes.'),
    });
  } catch (error) {
    couldnt(error);
  }
}

/** Takes one of them away: it can be had back. */
export async function removeShape(shape: CustomShapePreset) {
  try {
    await removeFromSharedLibrary([shape.id]);
    await readOwnShapes();
    toast.add({
      title: translate('{name} is gone from your shapes', {
        name: shape.name,
      }),
      actionProps: {
        children: translate('Undo'),
        onClick: () => void keep(shape).catch(couldnt),
      },
    });
  } catch (error) {
    couldnt(error);
  }
}
