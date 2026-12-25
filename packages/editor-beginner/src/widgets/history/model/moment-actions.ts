import { useT } from '@photo/editor';
import { type LucideIcon, SquareSplitHorizontalIcon } from 'lucide-react';

import { useColumn } from '../../../shared/model/column';
import { compare, comparing } from '../../../shared/model/compare';
import { type Moment, pickMoment } from '../../../shared/model/moments';

/** What can be done with a moment of the photo beside going there. */
export type MomentAction = { label: string; Icon: LucideIcon; run: () => void };

export function useMomentActions(
  photoId: string,
  moment: Moment,
): MomentAction[] {
  const t = useT();
  return [
    {
      label: t('Compare with this'),
      Icon: SquareSplitHorizontalIcon,
      run: () => {
        // On a phone, out of the way of the photo.
        useColumn.setState({ stack: false });
        pickMoment('compare', photoId, moment);
        if (!comparing(photoId)) compare(photoId, 'split');
      },
    },
  ];
}
