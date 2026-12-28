import { autoStack, unstack } from '@photo/doc';
import {
  changePhotoStacks,
  translate,
  useWorksStore,
  type Work,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { kept } from '../../../shared/model/marks';
import { pickNone } from './library';

/** The photos to be stacked by when they were taken; null: none are. */
export const useStackAsk = create<{ ids: readonly string[] | null }>()(() => ({
  ids: null,
}));

export const askStack = (ids: readonly string[] | null) =>
  useStackAsk.setState({ ids });

/** These of the photos there are. */
export function worksOf(ids: readonly string[]): Work[] {
  const of = new Set(ids);
  return (useWorksStore.getState().works ?? []).filter(({ id }) => of.has(id));
}

/** Stacks photos taken within `seconds` of each other; those in a stack stay in it. */
export function stackByTime(ids: readonly string[], seconds: number) {
  const works = worksOf(ids);
  let made: string[] = [];
  return kept(
    changePhotoStacks((now) => {
      const auto = autoStack(now, works, seconds);
      made = auto.made;
      return auto.stacks;
    }).then(() => {
      if (!made.length) return;
      pickNone();
      const notice = toast.add({
        type: 'success',
        title:
          made.length === 1
            ? translate('1 stack made')
            : translate('{count} stacks made', { count: made.length }),
        actionProps: {
          children: translate('Undo'),
          onClick: () => {
            toast.close(notice);
            void kept(
              changePhotoStacks((now) =>
                made.reduce((stacks, id) => unstack(stacks, id) ?? stacks, now),
              ),
            );
          },
        },
      });
    }),
  );
}
