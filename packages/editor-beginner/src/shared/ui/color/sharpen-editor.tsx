'use client';

import { SettingRows, useT, ValueRow } from '@photo/editor';
import { fieldSpec } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { LayerValues } from '../../model/layer-values';
import { aloneWhileAlt } from '../../model/stage/clipping';
import { EdgesButton } from '../edges-button';
import { SeeAt100 } from '../see-at-100';

/** The values of a Sharpen layer this shows, for a form beside it to leave out. */
export const SHARPEN_SHOWN: readonly string[] = ['masking'];

/** A Sharpen layer's own way in: the photo at 100 %, and Masking with the edges it keeps to. */
export function SharpenEditor({
  of,
  toolId,
}: {
  of: LayerValues & { laid: string };
  toolId: string;
}) {
  const t = useT();
  const { photoId, laid, values } = of;
  const tool = getTool(toolId);
  if (!tool) return null;
  return (
    <div>
      <SeeAt100 photoId={photoId} of={{ laid }} />
      <fieldset
        aria-label={t('Masking')}
        className="m-0 grid grid-cols-1 gap-2 border-0 p-0"
        onPointerDownCapture={(event) => {
          const slider =
            event.target instanceof Element &&
            event.target.closest('[data-slot="slider"]');
          if (!slider || event.button !== 0) return;
          aloneWhileAlt(event.nativeEvent, { photoId, view: 'edges', laid });
        }}
      >
        <SettingRows>
          <ValueRow
            id={`own-${laid}-masking`}
            field="masking"
            spec={fieldSpec(tool, 'masking')}
            value={values.masking}
            changed={of.changed('masking') ? 'value' : undefined}
            onChange={(masking) => of.set({ masking })}
            onReset={() => of.reset(['masking'])}
          />
        </SettingRows>
        <div>
          <EdgesButton photoId={photoId} laid={laid} />
        </div>
      </fieldset>
    </div>
  );
}
