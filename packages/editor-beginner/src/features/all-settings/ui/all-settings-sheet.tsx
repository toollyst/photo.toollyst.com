'use client';

import { type Photo, useIsPhone } from '@photo/editor';

import { useBeginner } from '../../../shared/model/beginner';
import { PhoneSheet } from '../../../shared/ui/phone-sheet';
import { useSettingsForm } from './settings-form';

/** On a phone, every setting of what is selected in a sheet from the bottom. */
export function AllSettingsSheet({ photo }: { photo: Photo }) {
  const open = useBeginner((s) => s.settings);
  const phone = useIsPhone();
  const { title, form } = useSettingsForm(photo);
  if (!phone) return null;
  return (
    <PhoneSheet
      title={title}
      open={open && !!form}
      onOpenChange={(next) => useBeginner.getState().setSettings(next)}
      className="h-[calc(100dvh-6rem)]"
    >
      {form}
    </PhoneSheet>
  );
}
