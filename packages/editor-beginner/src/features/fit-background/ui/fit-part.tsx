'use client';

import { FIT_KINDS, fitLayerOf, fitsOf, isFitted } from '@photo/doc';
import { type Photo, SettingRows, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { WandSparklesIcon } from 'lucide-react';

import { selectedLayer } from '../../../shared/model/layer-values';
import { LayerRow } from '../../../shared/ui/layer-row';
import { SwitchLine } from '../../../shared/ui/switch-line';
import { FIT_FIELDS, FIT_NAMES, fitAll, turnFit } from '../model/fit';
import { RealSize } from './real-size';

/**
 * With the values of a picture put on the photo: what makes it belong
 * there, all of it by one press, each on its own switch with how much of
 * it. Nothing for anything else.
 */
export function FitPart({ photo, id }: { photo: Photo; id: string }) {
  const t = useT();
  const layerId = fitLayerOf(photo, id);
  if (!layerId) return null;
  const fits = fitsOf(photo, layerId);
  const fitted = isFitted(photo, layerId);
  return (
    <section
      data-fit
      aria-label={t('Fit to the background')}
      className="grid grid-cols-1 gap-1 pt-3 pr-6 pb-2 pointer-coarse:pr-11"
    >
      <div className="flex min-h-9 items-center justify-between gap-2">
        <h3 className="m-0 text-xs font-medium whitespace-nowrap">
          {t('Fit to the background')}
        </h3>
        <Button
          size="sm"
          variant="outline"
          // Not `disabled`: it keeps the focus after it is used.
          aria-disabled={fitted}
          onClick={() => !fitted && fitAll(photo.id, layerId)}
          className="h-8 px-2.5 text-xs aria-disabled:opacity-50 pointer-coarse:h-11"
        >
          <WandSparklesIcon />
          {t('All at once')}
        </Button>
      </div>
      {FIT_KINDS.map((kind) => {
        const step = fits[kind];
        const on = !!step?.enabled;
        return (
          <div key={kind} data-fit-kind={kind}>
            <SwitchLine
              name={t(FIT_NAMES[kind])}
              checked={on}
              onChange={(next) => turnFit(photo.id, layerId, kind, next)}
            />
            {step && on ? (
              <div className="pb-2">
                <SettingRows inset>
                  {FIT_FIELDS[kind].map((field) => (
                    <LayerRow
                      key={field}
                      of={selectedLayer(photo, step)}
                      toolId={step.toolId}
                      field={field}
                    />
                  ))}
                </SettingRows>
              </div>
            ) : null}
          </div>
        );
      })}
      <RealSize photo={photo} layerId={layerId} />
    </section>
  );
}
