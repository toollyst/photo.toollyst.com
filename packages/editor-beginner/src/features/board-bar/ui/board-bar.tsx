'use client';

import {
  BOARD_TOOL,
  msg,
  type Photo,
  usePhotoStore,
  useT,
} from '@photo/editor';
import type { Step } from '@photo/engine-director';
import { getTool } from '@photo/engine-tools';
import { LayersIcon } from 'lucide-react';

import { defineLayerBar } from '../../../shared/lib/layer-bars';
import { BarChip, BarSeparator, GlassBar } from '../../../shared/ui/glass';
import { MoreMenu } from '../../../shared/ui/more-menu';

const LAYER = msg('Layer');

/**
 * The bar beside a layer with several things on it (a ready-made layer):
 * its name, each thing on it to pick and change on its own, and the ⋯ menu.
 */
export function BoardBar({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const group = step.groupId ? photo.groups[step.groupId] : undefined;
  const items = photo.steps.filter(
    (each) => each.groupId === step.groupId && each.toolId !== BOARD_TOOL,
  );
  return (
    <GlassBar label={t(group?.name ?? LAYER)}>
      <span className="flex items-center gap-1.5 px-2 text-[13px] whitespace-nowrap">
        <LayersIcon className="size-4 text-muted-foreground" />
        {t(group?.name ?? LAYER)}
      </span>
      {items.length ? <BarSeparator /> : null}
      {items.map((item) => {
        const tool = getTool(item.toolId);
        const Icon = tool?.icon ?? LayersIcon;
        return (
          <BarChip
            key={item.id}
            onClick={() =>
              usePhotoStore
                .getState()
                .select(photo.id, { kind: 'step', stepId: item.id })
            }
          >
            <Icon />
            {t(tool?.name ?? LAYER)}
          </BarChip>
        );
      })}
      <BarSeparator />
      <MoreMenu photo={photo} step={step} />
    </GlassBar>
  );
}

/** The bar beside a layer as a whole. */
export const boardBar = defineLayerBar({
  id: 'board',
  when: (step) => step?.toolId === BOARD_TOOL,
  Bar: ({ photo, step }) =>
    step ? <BoardBar photo={photo} step={step} /> : null,
});
