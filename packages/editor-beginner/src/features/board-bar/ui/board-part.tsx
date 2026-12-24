'use client';

import type { Step } from '@photo/doc';
import { BOARD_TOOL, msg, type Photo, selectOne, useT } from '@photo/editor';
import { getTool } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import { LayersIcon } from 'lucide-react';

import type { OwnPart } from '../../../shared/lib/own-parts';

/** What a layer with several things on it shows first: each, to pick it on its own. */
function BoardPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const items = photo.steps.filter(
    (each) => each.groupId === step.groupId && each.toolId !== BOARD_TOOL,
  );
  if (!items.length) return null;
  return (
    <ul className="-mx-2 grid grid-cols-1">
      {items.map((item) => {
        const tool = getTool(item.toolId);
        const Icon = tool?.icon ?? LayersIcon;
        return (
          <li key={item.id}>
            <Button
              variant="ghost"
              className="h-9 w-full justify-start gap-2 rounded-lg px-2 text-(length:--text-ui) font-normal pointer-coarse:h-11"
              onClick={() =>
                selectOne(photo.id, { kind: 'step', stepId: item.id })
              }
            >
              <Icon className="size-4 text-muted-foreground" />
              {t(tool?.name ?? msg('Layer'))}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

export const boardPart: OwnPart = {
  id: 'board',
  name: msg('What is on it'),
  when: (step) => step.toolId === BOARD_TOOL,
  Part: BoardPart,
};
