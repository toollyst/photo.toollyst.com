'use client';

import { cn, useKeyLabels, useT } from '@photo/editor';
import { IconButton } from '@photo/ui-fields';
import {
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  ListChecksIcon,
  SearchIcon,
} from 'lucide-react';

import { useColumn } from '../../../shared/model/column';
import { FIND_KEY, useLayerList } from '../../../shared/model/layer-list';
import { leaveFinding, openFinding, useFinding } from '../model/find';

const TILE =
  'size-7 shrink-0 rounded-md aria-pressed:bg-accent aria-pressed:text-foreground pointer-coarse:size-11';

/**
 * Beside the tabs, for the layers: looking for some, picking several with a
 * finger, and the list over the whole column. Not there over the history.
 */
export function ListButtons({ sheet = false }: { sheet?: boolean }) {
  const t = useT();
  const keyOf = useKeyLabels();
  const layers = useColumn((s) => s.tab === 'layers');
  const finding = useFinding((s) => s.open);
  const { several, tall } = useLayerList();
  if (!layers) return null;
  return (
    <>
      <IconButton
        label={t('Find layers')}
        shortcut={keyOf(FIND_KEY.id)}
        aria-pressed={finding}
        onClick={finding ? leaveFinding : openFinding}
        icon={<SearchIcon className="size-3.5" />}
        className={TILE}
      />
      <IconButton
        label={t('Pick several')}
        aria-pressed={several}
        onClick={() => useLayerList.setState({ several: !several })}
        icon={<ListChecksIcon className="size-3.5" />}
        className={cn(TILE, 'hidden pointer-coarse:grid')}
      />
      {sheet ? null : (
        <IconButton
          label={tall ? t('Values under the list') : t('Only the list')}
          aria-pressed={tall}
          onClick={() => useLayerList.setState({ tall: !tall })}
          icon={
            tall ? (
              <ChevronsDownUpIcon className="size-3.5" />
            ) : (
              <ChevronsUpDownIcon className="size-3.5" />
            )
          }
          // In the narrowest there is no room for it, nor anything it would cover.
          className={cn(TILE, '@max-[17rem]/top:hidden')}
        />
      )}
    </>
  );
}
