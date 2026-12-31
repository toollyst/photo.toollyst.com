'use client';

import {
  applyGraphicStyle,
  changeGraphicStyle,
  colorsUsed,
  defineGraphicStyle,
  graphicStylesOf,
  type Step,
  strayedFromStyle,
  unlinkGraphicStyle,
} from '@photo/doc';
import { type Photo, usePhotoStore, useT } from '@photo/editor';
import {
  PaletteIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
  UnlinkIcon,
} from 'lucide-react';

import { selectedIn } from '../../../shared/lib/selected-in';
import { openView } from '../../../shared/model/stage/opened-view';
import { BarChip } from '../../../shared/ui/glass';
import { KeepOwn } from '../../../shared/ui/keep-own';
import { NameField } from '../../../shared/ui/name-field';
import { ownPaints, Round } from '../../../shared/ui/round';

/**
 * Looks kept by name, to put on other layers: what follows one changes as
 * it is made anew from a layer that has strayed from it.
 */
export function StylePart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const { edit } = usePhotoStore.getState();
  const styles = graphicStylesOf(photo);
  const followed = styles.find(({ id }) => id === step.graphicStyle);
  return (
    <section
      aria-label={t('Styles')}
      data-styles={styles.length}
      className="grid grid-cols-1 gap-1.5"
    >
      <h3 className="m-0 text-xs font-medium whitespace-nowrap">
        {t('Styles')}
      </h3>
      <div className="flex flex-wrap gap-1">
        {styles.map(({ id, name, style }) => {
          const { fill, line } = ownPaints(style);
          return (
            <BarChip
              key={id}
              data-style={id}
              pressed={id === followed?.id}
              onClick={() =>
                edit(photo.id, (now) => applyGraphicStyle(now, [step.id], id))
              }
              className="h-auto min-h-[34px] max-w-full py-1 text-left whitespace-normal [overflow-wrap:anywhere]"
            >
              <span className="flex shrink-0 -space-x-3">
                {fill ? <Round paint={fill} /> : null}
                {line ? <Round paint={line} ring /> : null}
              </span>
              {name}
            </BarChip>
          );
        })}
        <BarChip
          data-keep-style
          onClick={() =>
            edit(photo.id, (now) =>
              defineGraphicStyle(now, {
                from: step.id,
                name: t('Style {number}', { number: styles.length + 1 }),
              }),
            )
          }
        >
          <PlusIcon className="size-4" />
          {t('Keep this look')}
        </BarChip>
      </div>
      {followed ? (
        <div className="grid grid-cols-1 gap-1.5 rounded-lg bg-foreground/5 p-2">
          <NameField
            key={followed.id}
            label={t('Name')}
            value={followed.name}
            onChange={(name) =>
              edit(photo.id, (now) =>
                changeGraphicStyle(now, followed.id, { name }),
              )
            }
          />
          <div className="flex flex-wrap gap-1">
            {strayedFromStyle(photo, step.id) ? (
              <BarChip
                onClick={() =>
                  edit(photo.id, (now) =>
                    defineGraphicStyle(now, {
                      from: step.id,
                      id: followed.id,
                    }),
                  )
                }
              >
                <RefreshCwIcon className="size-4" />
                {t('Make it like this layer')}
              </BarChip>
            ) : null}
            <KeepOwn photo={photo} kind="graphicStyles" own={followed.id} />
            <BarChip
              onClick={() =>
                edit(photo.id, (now) => unlinkGraphicStyle(now, [step.id]))
              }
            >
              <UnlinkIcon className="size-4" />
              {t('Let go of it')}
            </BarChip>
            <BarChip
              onClick={() =>
                edit(photo.id, (now) =>
                  changeGraphicStyle(now, followed.id, null),
                )
              }
            >
              <Trash2Icon className="size-4" />
              {t('Remove')}
            </BarChip>
          </div>
        </div>
      ) : null}
      {colorsUsed(photo, selectedIn(photo)).length > 1 ? (
        <BarChip
          data-recolor-this
          onClick={() => openView(photo.id, 'recolor')}
          className="justify-self-start"
        >
          <PaletteIcon className="size-4" />
          {t('Recolor')}
        </BarChip>
      ) : null}
    </section>
  );
}
