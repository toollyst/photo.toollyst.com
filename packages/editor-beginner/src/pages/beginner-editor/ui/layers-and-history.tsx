'use client';

import { cn, type Photo } from '@photo/editor';

import {
  HistoryPanel,
  LayersPanel,
  StackTabs,
  StackTabsList,
} from '../../../shared/ui/stack-tabs';
import { History } from '../../../widgets/history';
import {
  LayerStack,
  LayersButton,
  ListButtons,
} from '../../../widgets/layer-stack';

/** The top of the column: the photo's layers, or its history in their place. */
export function LayersAndHistory({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  return (
    <StackTabs className={cn('@container/top', className)}>
      <div className="flex shrink-0 items-center border-b pr-1.5">
        <StackTabsList className="flex-1" />
        <ListButtons />
      </div>
      <LayersPanel>
        <LayerStack photo={photo} className="flex-1" />
      </LayersPanel>
      <HistoryPanel>
        <History photo={photo} className="flex-1" />
      </HistoryPanel>
    </StackTabs>
  );
}

/** A phone's button to the same two, in a sheet. */
export const PhoneLayers = ({ photo }: { photo: Photo }) => (
  <LayersButton photo={photo} history={<History photo={photo} loose />} />
);
