'use client';

import { type Step, SYMBOLS_TOOL } from '@photo/doc';
import { type Photo, selectOne, toolOf, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Link2Icon } from 'lucide-react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { pressTool } from '../../../shared/lib/photo-layers';
import { Says } from '../../../shared/ui/ways';
import { sprayedName } from '../model/run';
import { SPRAYER } from '../model/spray';

const ROW =
  'h-auto min-h-9 w-full justify-start gap-2 rounded-lg px-2.5 py-1.5 text-left text-(length:--text-ui) font-normal whitespace-normal [overflow-wrap:anywhere] pointer-coarse:min-h-11';

/** Sprayed copies: how many, of what, and the brushes that change them. */
function SymbolsPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const tool = toolOf(SPRAYER);
  const of = String(step.values.brushArt ?? '');
  const name = sprayedName(photo, { set: step.id });
  const count = (step.values.instances as unknown[] | undefined)?.length ?? 0;
  return (
    <div className="grid grid-cols-1 gap-1.5">
      <Says>
        {count === 1 ? t('One copy.') : t('{count} copies.', { count })}
      </Says>
      {name ? (
        <Button
          variant="outline"
          data-original={of}
          onClick={() =>
            selectOne(
              photo.id,
              photo.groups[of]
                ? { kind: 'group', groupId: of }
                : { kind: 'step', stepId: of },
            )
          }
          className={ROW}
        >
          <Link2Icon className="size-4 text-muted-foreground" />
          {t('Original: {name}', { name: t(name) })}
        </Button>
      ) : (
        <Says>{t('Its original is gone.')}</Says>
      )}
      {tool ? (
        <Button
          variant="outline"
          data-sprayer
          onClick={() => pressTool(photo.id, SPRAYER)}
          className={ROW}
        >
          <tool.icon className="size-4 text-muted-foreground" />
          {t(tool.name)}
        </Button>
      ) : null}
    </div>
  );
}

export const symbolsPart: OwnPart = {
  id: 'symbols',
  when: ({ toolId }) => toolId === SYMBOLS_TOOL,
  Part: SymbolsPart,
};
