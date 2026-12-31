'use client';

import {
  changeSky,
  isSkyHeld,
  removeSky,
  type SkyChange,
  type SkyIn,
  type SkyValues,
  type Step,
  skyIn,
  skyOf,
  skyPicture,
} from '@photo/doc';
import {
  BOARD_TOOL,
  layerFrame,
  msg,
  type Photo,
  putSky,
  SettingRows,
  selectOne,
  usePhotoStore,
  useT,
  ValueRow,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { FlipHorizontal2Icon, MountainIcon, Trash2Icon } from 'lucide-react';

import type { FeatureScreen } from '../../../shared/lib/feature-forms';
import type { OwnPart } from '../../../shared/lib/own-parts';
import { closeView } from '../../../shared/model/stage/opened-view';
import { triedHeld } from '../../../shared/model/tools/held';
import { PhotoChoices } from '../../../shared/ui/photo-choices';
import { ThingCard } from '../../../shared/ui/thing-card';
import { SKY_GROUPS } from '../model/values';

/** Sets it, or says that a layer of it is locked. */
function change(photo: Photo, sky: SkyIn, asked: SkyChange) {
  if (isSkyHeld(photo, sky)) return triedHeld();
  usePhotoStore
    .getState()
    .edit(photo.id, (now) => changeSky(now, sky.groupId, asked));
}

/** The skies to choose from, and what is said while one is put in. */
function Choices({
  photo,
  value,
  instead,
  onPut,
}: {
  photo: Photo;
  value?: string;
  /** The sky it goes in place of. */
  instead?: string;
  onPut?: () => void;
}) {
  return (
    <>
      <PhotoChoices
        photoId={photo.id}
        value={value}
        onPick={(sky) => {
          if (sky === value) return;
          void putSky(photo.id, { sky }, instead).then((put) => {
            if (!put) return;
            selectOne(photo.id, { kind: 'step', stepId: put.pictureId });
            onPut?.();
          });
        }}
      />
      <ThingCard photoId={photo.id} things={['sky']} />
    </>
  );
}

const BUTTON =
  'h-8 min-w-0 px-2.5 text-xs whitespace-nowrap pointer-coarse:h-11';

/** A sky that is in: another in its place, where it is, its edge, and the light of the rest under it. */
function SkyValuesPart({ photo, sky }: { photo: Photo; sky: SkyIn }) {
  const t = useT();
  const { values } = sky;
  const own = (key: keyof SkyValues, value: unknown) =>
    change(photo, sky, { [key]: value });
  return (
    <div data-sky className="grid grid-cols-1 gap-4">
      <section aria-label={t('Another sky')} className="grid grid-cols-1 gap-2">
        <Choices
          photo={photo}
          value={sky.photo ?? undefined}
          instead={sky.groupId}
        />
        <div className="flex flex-wrap gap-1.5">
          <Button
            size="sm"
            variant="outline"
            aria-pressed={values.flip}
            onClick={() => own('flip', !values.flip)}
            className={BUTTON}
          >
            <FlipHorizontal2Icon />
            {t('Mirrored')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            title={t('Its horizon back on the photo’s')}
            onClick={() =>
              void putSky(
                photo.id,
                { sky: skyPicture(sky, layerFrame(photo)) },
                sky.groupId,
              )
            }
            className={BUTTON}
          >
            <MountainIcon />
            {t('To the horizon')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              usePhotoStore
                .getState()
                .edit(photo.id, (now) => removeSky(now, sky.groupId))
            }
            className={BUTTON}
          >
            <Trash2Icon />
            {t('Take it out')}
          </Button>
        </div>
      </section>
      {SKY_GROUPS.map((group) =>
        group.label === SKY_GROUPS[2].label && !sky.relit ? null : (
          <section
            key={group.label}
            aria-label={t(group.label)}
            className="grid grid-cols-1 gap-2"
          >
            <h3 className="m-0 text-xs font-medium whitespace-nowrap">
              {t(group.label)}
            </h3>
            <SettingRows inset>
              {group.values.map(({ key, spec, track }) => (
                <ValueRow
                  key={key}
                  id={`sky-${sky.groupId}-${key}`}
                  field={key}
                  spec={spec}
                  track={track}
                  value={values[key]}
                  changed={values[key] === spec.default ? undefined : 'value'}
                  onChange={(next) => own(key, next)}
                  onReset={() => own(key, spec.default)}
                  without={{
                    photoId: photo.id,
                    reset: () => ({
                      sky: sky.groupId,
                      values: { [key]: spec.default },
                    }),
                  }}
                />
              ))}
            </SettingRows>
          </section>
        ),
      )}
    </div>
  );
}

/** Its picture, its layer, or all of it: the parts under it have their own values. */
const isOfSky = (step: Step, photo: Photo) => {
  const sky = skyOf(photo, step.id);
  if (!sky) return null;
  const own =
    step.id === sky.pictureId ||
    (step.toolId === BOARD_TOOL &&
      (step.groupId === sky.groupId || step.groupId === sky.skyId));
  return own ? sky : null;
};

export const skyPart: OwnPart = {
  id: 'sky',
  name: msg('Sky'),
  when: (step, photo) => isOfSky(step, photo) !== null,
  Part: ({ photo, step }) => {
    const sky = isOfSky(step, photo);
    return sky ? <SkyValuesPart photo={photo} sky={sky} /> : null;
  },
  omit: ['photos', 'fit', 'radius'],
};

/** Which sky, before there is one; with one, the same goes in its place. */
function SkyScreen({ photo }: { photo: Photo }) {
  const t = useT();
  const sky = skyIn(photo);
  return (
    <div data-sky-choices className="grid grid-cols-1 gap-3">
      <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {t(
          'Pick a photo with the sky you want. It goes where this photo’s sky is, and what is under it is lit to fit.',
        )}
      </p>
      <Choices
        photo={photo}
        value={sky?.photo ?? undefined}
        instead={sky?.groupId}
        onPut={closeView}
      />
    </div>
  );
}

export const skyScreen: FeatureScreen = {
  id: 'sky-replacement',
  Screen: SkyScreen,
};
