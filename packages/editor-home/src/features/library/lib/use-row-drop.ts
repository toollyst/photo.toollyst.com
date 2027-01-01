import { type Collection, isHand, isSet, moveCollection } from '@photo/doc';
import { useCollectionsStore } from '@photo/editor';
import { type DragEvent, useState } from 'react';

import { putIn, putInSet } from '../model/collections';
import { draggedPhotos, isPhotoDrag } from './use-photo-drag';

const COLLECTION = 'application/x-toollyst-collection';

/** The collection dragged, which the page isn't told until it is dropped. */
let dragged: string | null = null;

/** Whether what is dragged can go in a collection: photos in one chosen by hand, a collection in a set. */
function takes(event: DragEvent, collection: Collection): boolean {
  if (isPhotoDrag(event)) return isHand(collection);
  if (!event.dataTransfer.types.includes(COLLECTION) || !dragged) return false;
  const all = useCollectionsStore.getState().collections ?? [];
  return isSet(collection) && !!moveCollection(all, dragged, collection.id);
}

/** What the list's collections do while photos or one of them are dragged onto them. */
export function useRowDrop() {
  const [over, setOver] = useState<string | null>(null);
  return {
    over,
    of: (collection: Collection) => ({
      draggable: true,
      onDragStart: (event: DragEvent) => {
        dragged = collection.id;
        event.dataTransfer.setData(COLLECTION, collection.id);
        event.dataTransfer.effectAllowed = 'move';
      },
      onDragOver: (event: DragEvent) => {
        if (!takes(event, collection)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = isPhotoDrag(event) ? 'copy' : 'move';
        setOver(collection.id);
      },
      onDragLeave: () => setOver(null),
      onDragEnd: () => setOver(null),
      onDrop: (event: DragEvent) => {
        setOver(null);
        if (!takes(event, collection)) return;
        event.preventDefault();
        if (isPhotoDrag(event)) void putIn(collection, draggedPhotos());
        else if (dragged) void putInSet(dragged, collection.id);
      },
    }),
  };
}
