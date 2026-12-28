import { toast } from '@photo/ui/components/toast';

import { translate } from '../../../shared/i18n';
import type { Pasted } from './paste';

/** Says that edits were put on photos, with one Undo for all of them. */
export function tellPasted(
  { changed, undo }: Pick<Pasted, 'changed' | 'undo'>,
  { title, description }: { title: string; description?: string },
) {
  if (!changed.length) {
    toast.add({ type: 'info', title, description });
    return;
  }
  const id = toast.add({
    type: 'success',
    title,
    description,
    // Long enough to look at the photos first.
    timeout: 10_000,
    actionProps: {
      children: translate('Undo'),
      onClick: async () => {
        toast.close(id);
        const { back, kept } = await undo();
        toast.add({
          type: kept ? 'info' : 'success',
          title:
            back === 1
              ? translate('1 photo is as it was')
              : translate('{count} photos are as they were', { count: back }),
          ...(kept
            ? {
                description:
                  kept === 1
                    ? translate('1 was changed since, and stays.')
                    : translate('{count} were changed since, and stay.', {
                        count: kept,
                      }),
              }
            : {}),
        });
      },
    },
  });
}
