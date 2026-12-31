'use client';

import { msg, SettingRows, usePhotoStore, useT } from '@photo/editor';
import { fieldSpec } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { useEffect, useLayoutEffect, useState } from 'react';

import { placeOf } from '../../../shared/lib/look-rows';
import { PHOTO_LAYERS } from '../../../shared/lib/photo-layers';
import { TilePictures } from '../../../shared/lib/tile-picture';
import { ownLayer } from '../../../shared/model/layer-values';
import { lookOver } from '../../../shared/model/stage/looks';
import { LookGrid } from '../../../shared/ui/color/look-grid';
import { LayerRow } from '../../../shared/ui/layer-row';
import { PressedAlone } from '../../../shared/ui/pressed-alone';
import { Stuck } from '../../../shared/ui/stuck';
import { TilePicture } from '../../../shared/ui/tile-picture';
import {
  modelOverProfile,
  pressProfile,
  profileLook,
  profileOf,
  profilePictures,
} from '../model/profiles';

const { adjust: ADJUST } = PHOTO_LAYERS;
const SECTION = 'profiles';

const profiles = (): { value: string; label: string }[] => {
  const tool = getTool(ADJUST);
  const spec = tool && fieldSpec(tool, 'profile');
  return spec?.type === 'select'
    ? spec.options.map(({ value, label }) => ({ value: String(value), label }))
    : [];
};

/** The pictures of the profiles while they show: drawn again as the photo's other settings change. */
function usePictures(photoId: string) {
  const [pictures] = useState(() => new TilePictures(profilePictures(photoId)));
  useLayoutEffect(() => {
    pictures.open();
    const stop = usePhotoStore.subscribe((state, before) => {
      if (
        state.computing[photoId] === before.computing[photoId] &&
        state.results[photoId] === before.results[photoId]
      ) {
        return;
      }
      pictures.renew();
      pictures.next();
    });
    return () => {
      stop();
      pictures.close();
    };
  }, [pictures, photoId]);
  useEffect(() => () => pictures.clear(), [pictures]);
  return pictures;
}

/** The profiles, each on this photo, and how much of the one it has. */
export function ProfileOptions({ photoId }: { photoId: string }) {
  // Another photo: other pictures.
  return <PhotoProfiles key={photoId} photoId={photoId} />;
}

function PhotoProfiles({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const pictures = usePictures(photoId);
  const [stuck, setStuck] = useState(0);
  const [start] = useState(() =>
    placeOf(SECTION, photo ? profileOf(photo) : ''),
  );
  if (!photo) return null;
  const now = profileOf(photo);
  const plain = now === 'standard';
  const over = modelOverProfile(photo)?.toolId;
  return (
    <>
      <Stuck onHeight={setStuck}>
        <div inert={plain} className={plain ? 'opacity-50' : undefined}>
          <SettingRows>
            <LayerRow
              of={ownLayer(photo, ADJUST)}
              toolId={ADJUST}
              field="profileAmount"
              name={msg('Profile amount')}
            />
          </SettingRows>
        </div>
        {over ? <PressedAlone toolId={over} /> : null}
      </Stuck>
      <LookGrid
        label={t('Profiles')}
        sections={[
          {
            id: SECTION,
            open: true,
            items: profiles().map(({ value, label }) => ({
              id: value,
              name: t(label),
              on: value === now,
            })),
          },
        ]}
        startAt={start}
        under={stuck}
        picture={({ id }) => (
          <TilePicture
            id={id}
            pictures={pictures}
            className="size-full bg-muted"
          />
        )}
        onLook={(item) =>
          lookOver(item && !over ? profileLook(photoId, item.id) : null)
        }
        onPress={({ id }) => pressProfile(photoId, id)}
        onFold={() => {}}
      />
    </>
  );
}
