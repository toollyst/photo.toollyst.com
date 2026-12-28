import type { InfoChange, LibraryItem } from '@photo/doc';
import { changeEachInfo, translate, useWorksStore } from '@photo/editor';
import { toast } from '@photo/ui/components/toast';

import { kept } from '../../../shared/model/marks';

/*
 * What is said of photos from the info panel: kept as it is said. What
 * changes many at once, or takes something off, says so with Undo.
 */

type Said = LibraryItem['info'];

/** The change that puts back what these said before, field by field. */
function backTo(info: Said, change: InfoChange): InfoChange {
  const back: Record<string, unknown> = {};
  for (const key of Object.keys(change)) {
    if (/keywords/i.test(key)) back.keywords = info.keywords;
    else back[key] = info[key as keyof Said] ?? null;
  }
  return back as InfoChange;
}

/** Changes what is said of each photo; `title` tells it, with Undo. */
export async function sayEach(
  changes: ReadonlyMap<string, InfoChange>,
  title?: string,
) {
  if (!changes.size) return;
  const before = new Map(
    (useWorksStore.getState().works ?? []).flatMap(({ id, info }) => {
      const change = changes.get(id);
      return change ? [[id, backTo(info, change)] as const] : [];
    }),
  );
  await kept(
    changeEachInfo(changes).then(() => {
      if (!title) return;
      const notice = toast.add({
        type: 'success',
        title,
        actionProps: {
          children: translate('Undo'),
          onClick: () => {
            toast.close(notice);
            void kept(changeEachInfo(before));
          },
        },
      });
    }),
  );
}

/** Says the same of photos. */
export const say = (
  ids: readonly string[],
  change: InfoChange,
  title?: string,
) => sayEach(new Map(ids.map((id) => [id, change])), title);

/** "1 photo" or "12 photos", with what was done to them. */
export const changedWords = (count: number) =>
  count === 1
    ? translate('Changed on 1 photo')
    : translate('Changed on {count} photos', { count });
