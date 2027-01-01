import type { RenamedPhoto } from '@photo/doc';
import { renamePhotos, translate } from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { kept } from '../../../shared/model/marks';
import { pickNone } from './library';

/** The photos to be named, in their order; null: none are. */
export const useRenameAsk = create<{ ids: readonly string[] | null }>()(() => ({
  ids: null,
}));

export const askRename = (ids: readonly string[] | null) =>
  useRenameAsk.setState({ ids });

/** Names them, with the way back. */
export function rename(names: readonly RenamedPhoto[]) {
  const changed = names.filter(({ name, next }) => name !== next);
  askRename(null);
  if (!changed.length) return;
  pickNone();
  return kept(
    renamePhotos(new Map(changed.map(({ id, next }) => [id, next]))).then(
      (had) => {
        const notice = toast.add({
          type: 'success',
          title:
            had.size === 1
              ? translate('1 photo renamed')
              : translate('{count} photos renamed', { count: had.size }),
          description: translate('Your files keep their names.'),
          actionProps: {
            children: translate('Undo'),
            onClick: () => {
              toast.close(notice);
              void kept(renamePhotos(had));
            },
          },
        });
      },
    ),
  );
}
