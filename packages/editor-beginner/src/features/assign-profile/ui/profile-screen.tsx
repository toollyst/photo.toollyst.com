'use client';

import { ASSIGN_TOOL, ownStep, ownValue, removeStep } from '@photo/doc';
import {
  isRawPhoto,
  msg,
  type Photo,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { getLayerSpec, type RgbSpaceId } from '@photo/engine';
import { RadioGroup, RadioGroupItem } from '@photo/ui/components/radio-group';
import { useId } from 'react';

import type { FeatureScreen } from '../../../shared/lib/feature-forms';
import { setOwn } from '../../../shared/model/own-values';
import { Says } from '../../../shared/ui/ways';
import { useFileProfile } from '../model/file-profile';

/** Before any is given: read as it was. */
const NOTHING = { space: 'srgb', was: 'srgb' };

/** As the file says. */
const FILE = 'file';

const spec = getLayerSpec('assign-profile')?.props.space;
const SPACES = spec?.type === 'select' ? spec.options : [];

/** When each is the one: what a photo looks like that is taken for sRGB's. */
const WHEN: Record<string, string> = {
  srgb: msg('Most pictures for screens'),
  'display-p3': msg('Phones and Macs of today'),
  'adobe-rgb': msg('Cameras set to it, and print: looks a little dull'),
  'prophoto-rgb': msg('RAW files developed elsewhere: looks very dull'),
};

/** Which space the numbers of the photo's file were meant in, for one that opened with its colors off. */
function ProfileScreen({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const file = useFileProfile(photo);
  const step = ownStep(photo, ASSIGN_TOOL);
  const now = step?.enabled ? ownValue(photo, ASSIGN_TOOL, 'space') : FILE;
  if (isRawPhoto(photo.id)) {
    return (
      <Says>
        {t(
          'A RAW file has the camera’s own numbers: its colors are made from them here, by no profile.',
        )}
      </Says>
    );
  }
  const was: RgbSpaceId = file?.space ?? 'srgb';
  const pick = (next: string) => {
    if (next !== FILE) {
      setOwn(photo.id, ASSIGN_TOOL, { space: next, was }, { starts: NOTHING });
      return;
    }
    usePhotoStore.getState().edit(photo.id, (photo) => {
      const own = ownStep(photo, ASSIGN_TOOL);
      const edit = own && removeStep(photo, photo.steps.indexOf(own));
      return edit ? { ...edit, label: 'Assign profile' } : null;
    });
  };
  const choices = [
    {
      value: FILE,
      name: t('As the file says'),
      about:
        file === undefined
          ? ''
          : file
            ? file.name
            : t('It says nothing: taken for sRGB'),
    },
    // The one the file is read by is what it says.
    ...SPACES.filter(({ value }) => value !== was).map(({ value, label }) => ({
      value: String(value),
      name: t(label),
      about: t(WHEN[String(value)] ?? ''),
    })),
  ];
  return (
    <div className="grid grid-cols-1 gap-3">
      <Says>
        {t(
          'For a photo that opened with its colors off. The numbers in the file stay; which colors they stand for changes.',
        )}
      </Says>
      <RadioGroup
        aria-label={t('Color profile')}
        value={String(now)}
        onValueChange={(next) => pick(String(next))}
        className="grid-cols-1 gap-0"
      >
        {choices.map(({ value, name, about }) => (
          <label
            key={value}
            htmlFor={`${id}-${value}`}
            className="flex min-h-11 cursor-pointer items-center gap-2.5 py-1"
          >
            <RadioGroupItem
              id={`${id}-${value}`}
              value={value}
              data-profile={value}
              disabled={file === undefined}
            />
            <span className="grid min-w-0 grid-cols-1">
              <span className="text-(length:--text-ui) whitespace-nowrap">
                {name}
              </span>
              {/* As tall while it is read. */}
              <span className="min-h-4 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {about}
              </span>
            </span>
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}

export const profileScreen: FeatureScreen = {
  id: ASSIGN_TOOL,
  Screen: ProfileScreen,
};
