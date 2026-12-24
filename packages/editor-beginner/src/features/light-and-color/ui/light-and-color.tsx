'use client';

import { ownStep, removeTools } from '@photo/doc';
import {
  type Photo,
  SettingRows,
  usePhotoStore,
  useT,
  ValueRow,
} from '@photo/editor';
import { fieldSpec } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import { RotateCcwIcon } from 'lucide-react';

import { resetPhotoProp, setPhotoProp } from '../../../shared/lib/photo-layers';
import { RESET, SETTINGS, settingValue } from '../lib/settings';

/**
 * The photo's light and color: eight settings always open, in the rows of
 * a layer's form. Each belongs to a layer of the photo's own, added as it
 * is first moved.
 */
export function LightAndColor({ photo }: { photo: Photo }) {
  const t = useT();
  const changed = RESET.some((tool) => ownStep(photo, tool));
  return (
    <section aria-label={t('Light and color')}>
      <h3 className="flex h-10 items-center text-xs font-medium whitespace-nowrap">
        {t('Light and color')}
      </h3>
      {/*
       * Two by two where there is the width for it (under an upright
       * tablet's photo), the room of the resets between them.
       */}
      <div className="@container">
        <div className="grid grid-cols-1 gap-y-2.5 @min-[32rem]:grid-cols-2">
          {[SETTINGS.slice(0, 4), SETTINGS.slice(4)].map((half) => (
            <SettingRows key={half[0].id}>
              {half.map(({ id, name, layer, path }) => {
                const tool = getTool(layer);
                const spec = tool && fieldSpec(tool, id);
                if (!spec) return null;
                const value = settingValue(photo, layer, id);
                const set = (next: unknown) =>
                  setPhotoProp(photo.id, layer, path, next);
                return (
                  <ValueRow
                    key={id}
                    id={`photo-${photo.id}-${id}`}
                    field={id}
                    spec={{ ...spec, label: name, hint: undefined }}
                    value={value}
                    changed={value ? 'value' : undefined}
                    onChange={set}
                    onReset={() => resetPhotoProp(photo.id, layer, path)}
                  />
                );
              })}
            </SettingRows>
          ))}
        </div>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        // Not `disabled`: it keeps the focus after it is used.
        aria-disabled={!changed}
        className="my-3 w-full aria-disabled:opacity-50 pointer-coarse:h-11"
        onClick={() => {
          if (!changed) return;
          usePhotoStore
            .getState()
            .edit(photo.id, (now) => removeTools(now, RESET));
        }}
      >
        <RotateCcwIcon />
        {t('Reset values')}
      </Button>
    </section>
  );
}
