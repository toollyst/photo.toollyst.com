'use client';

import { type Photo, useIsPhone } from '@photo/editor';
import { useRef } from 'react';

import { useBeginner } from '../../../shared/model/stage/beginner';
import { FloatingSheet } from '../../../shared/ui/floating-sheet';
import { type Place, usePlace } from '../lib/use-place';
import { useSettingsForm } from './settings-form';

/**
 * Every setting of what is selected, opened in place (from the bar's ⋯): a
 * glass panel beside the item on the photo, or over the bar of a layer on
 * the whole photo. Not a drawer: nothing dims, the item stays in view and
 * can still be moved. Put it in the item's box (`item`) or the bar's
 * (`above`). A phone has `AllSettingsSheet` instead.
 */
export function SettingsBeside({ photo, at }: { photo: Photo; at: Place }) {
  const open = useBeginner((s) => s.settings);
  const phone = useIsPhone();
  const { title, form } = useSettingsForm(photo);
  const ref = useRef<HTMLElement | null>(null);
  const shown = open && !phone && !!form;
  const style = usePlace(ref, at, shown);
  return (
    <FloatingSheet
      ref={ref}
      title={title}
      open={shown}
      onClose={() => useBeginner.getState().setSettings(false)}
      className="pointer-events-auto w-[360px] max-w-[calc(100vw-32px)] translate-x-0"
      style={style}
    >
      <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4 pb-1 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
        {form}
      </div>
    </FloatingSheet>
  );
}
