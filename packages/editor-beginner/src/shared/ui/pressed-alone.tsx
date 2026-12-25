'use client';

import { useT } from '@photo/editor';
import { getTool } from '@photo/engine-tools';

/** Why the stage stays as it is while a grid is looked over: a layer over what is picked (`toolId`) runs a model again for each. */
export function PressedAlone({ toolId }: { toolId: string }) {
  const t = useT();
  return (
    <p
      data-pressed-alone
      className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]"
    >
      {t('It shows once pressed: {layer} over it has to be worked out again.', {
        layer: t(getTool(toolId)?.name ?? 'Layer'),
      })}
    </p>
  );
}
