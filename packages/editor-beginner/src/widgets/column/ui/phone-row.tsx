'use client';

import { type Photo, putDown, useHeldTool, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import type { ComponentType } from 'react';

import { useStill } from '../../../shared/lib/use-still';
import { openSheet, toolWithOptions } from '../../../shared/model/column';
import { useTarget } from '../../../shared/model/looking';
import { TargetName } from './title';
import { ToolRow } from './tool-row';
import { GroupTools } from './values';

const ROW = 'flex h-13 items-center gap-2 px-3';

/**
 * On a phone, the one line over the dock: the layers, what is selected and
 * its values (in a sheet), then the photo's tools, sliding when they are
 * more than fit. With a tool in hand, its options and Done.
 */
export function PhoneRow({
  photo: now,
  layers: Layers,
  className,
}: {
  photo: Photo;
  /** The layers' button: the selected one's picture, opening them all. */
  layers: ComponentType<{ photo: Photo }>;
  className?: string;
}) {
  const t = useT();
  const photo = useStill(now);
  const { target } = useTarget(photo);
  const tool = toolWithOptions(useHeldTool(photo.id));

  if (tool?.Row) {
    return (
      <div className={className}>
        <section data-bar={tool.id} aria-label={t(tool.name)} className={ROW}>
          <h2 className="shrink-0 text-(length:--text-ui) font-medium whitespace-nowrap">
            {t(tool.name)}
          </h2>
          <GroupTools photoId={photo.id} tool={tool} />
          <tool.Row photoId={photo.id} />
          <Button
            size="sm"
            onClick={() => putDown(photo.id)}
            className="shrink-0 pointer-coarse:h-11"
          >
            {t('Done')}
          </Button>
        </section>
      </div>
    );
  }
  return (
    <div className={className}>
      <div className={ROW}>
        <Layers photo={photo} />
        <TargetName photo={photo} className="max-w-32 shrink-0" />
        <Button
          variant="outline"
          onClick={openSheet}
          className="h-10 shrink-0 rounded-lg px-3 text-(length:--text-ui) whitespace-nowrap pointer-coarse:h-11"
        >
          {target.kind === 'photo'
            ? t('Adjust')
            : target.kind === 'step'
              ? t('Values')
              : t('Features')}
        </Button>
        <ToolRow
          photoId={photo.id}
          className="min-w-0 flex-1 overflow-x-auto scrollbar-none"
        />
      </div>
    </div>
  );
}
