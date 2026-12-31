import {
  type Edit,
  heldOwn,
  maskOf,
  ownIndex,
  ownStep,
  ownSteps,
  runsModel,
  type Step,
  setToolProp,
} from '@photo/doc';
import {
  type Photo,
  pictureAfter,
  renderSteps,
  translate,
  usePhotoStore,
} from '@photo/editor';
import { type FormValues, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { toast } from '@photo/ui/components/toast';

import { PHOTO_LAYERS } from '../../../shared/lib/photo-layers';
import {
  isCalculating,
  smallPicture,
} from '../../../shared/lib/stage/small-picture';
import type { TilePictureDeps } from '../../../shared/lib/tile-picture';
import { modelOver } from '../../../shared/model/lut-pick';
import { type Look, pressLook } from '../../../shared/model/stage/looks';

const { adjust: ADJUST } = PHOTO_LAYERS;

/** Where the photo's own Adjust is, or a new one would go. */
const adjustAt = (photo: Photo): number => {
  const own = ownStep(photo, ADJUST);
  return own ? photo.steps.indexOf(own) : ownIndex(photo, ADJUST);
};

/** The profile a photo has. */
export const profileOf = (photo: Photo): string =>
  String(ownStep(photo, ADJUST)?.values.profile ?? 'standard');

/** A layer over the photo's profile that runs a model again for each. */
export const modelOverProfile = (photo: Photo): Step | undefined =>
  modelOver(photo, adjustAt(photo));

const profileEdit = (
  photo: Photo,
  value: string,
  others: string[],
): Edit<string> | null =>
  value === profileOf(photo)
    ? null
    : setToolProp(photo, {
        toolId: ADJUST,
        path: 'layer.profile',
        value,
        others,
      });

/** A profile on the photo itself, before it is picked. */
export const profileLook = (photoId: string, value: string): Look => ({
  photoId,
  key: `profile:${value}`,
  make(photo) {
    const edit = profileEdit(photo, value, []);
    return edit && { steps: edit.steps, groups: edit.groups ?? photo.groups };
  },
});

/** All that is pressed while the grid is open is one undo of a key. */
const keys = new Map<string, string>();
export const beginPicking = (photoId: string) =>
  void keys.set(photoId, `profile-pick:${crypto.randomUUID()}`);
export const endPicking = (photoId: string) => void keys.delete(photoId);

/** Puts a profile on. Says so when the photo's light and color are hidden or locked. */
export function pressProfile(photoId: string, value: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo || value === profileOf(photo)) return;
  if (heldOwn(photo, [ADJUST]).length) {
    toast.add({
      type: 'info',
      title: translate(
        'Hidden or locked: {layers}. The values stay as they are.',
        { layers: translate(getTool(ADJUST)?.name ?? 'Layer') },
      ),
    });
    return;
  }
  const key = keys.get(photoId);
  const put = async () => {
    usePhotoStore.getState().edit(photoId, (now, others) => {
      const edit = profileEdit(now, value, others);
      return (
        edit && {
          ...edit,
          live: false,
          ...(key ? { key, mergeAnyTime: true as const } : {}),
        }
      );
    });
  };
  // A model over it runs for the press alone.
  void (modelOverProfile(photo)
    ? put()
    : pressLook(profileLook(photoId, value), put));
}

/** What a step is drawn with outside its photo. */
const runOf = (step: Step): { toolId: string; values: FormValues } => {
  const tool = getTool(step.toolId);
  return { toolId: step.toolId, values: tool ? valuesOf(tool, step) : {} };
};

/** The photo's own settings over its profile, those drawn without running a model. */
const settingsOver = (photo: Photo): Step[] => {
  const at = adjustAt(photo);
  return ownSteps(photo).filter(
    (step) =>
      step.enabled &&
      step.toolId !== ADJUST &&
      photo.steps.indexOf(step) >= at &&
      !maskOf(step) &&
      !runsModel(photo, step),
  );
};

const intoProfile = (photo: Photo): string =>
  photo.steps[adjustAt(photo) - 1]?.id ?? 'source';

let drawn = 0;

/** A photo's small picture with each profile, everything else set for it as it is. */
export const profilePictures = (photoId: string): TilePictureDeps => {
  const photoNow = () => usePhotoStore.getState().photos[photoId];
  return {
    async source(box) {
      const photo = photoNow();
      const small =
        photo &&
        (await smallPicture(photoId, intoProfile(photo), box, {
          preview: true,
        }));
      // PNG: loses nothing before the profile.
      return small ? small.canvas.convertToBlob({ type: 'image/png' }) : null;
    },
    async draw(source, profile) {
      const photo = photoNow();
      if (!photo) return null;
      const own = ownStep(photo, ADJUST);
      const values = own?.enabled ? runOf(own).values : {};
      drawn += 1;
      return renderSteps(`profile-tile:${drawn}`, source, [
        { toolId: ADJUST, values: { ...values, profile } },
        ...settingsOver(photo).map(runOf),
      ]);
    },
    busy: () => isCalculating(photoId),
    version() {
      const photo = photoNow();
      if (!photo) return null;
      const own = ownStep(photo, ADJUST);
      const { profile: _, ...values } = own?.enabled ? own.values : {};
      return JSON.stringify([
        pictureAfter(photoId, intoProfile(photo))?.chain,
        photo.source.url,
        values,
        settingsOver(photo).map(runOf),
      ]);
    },
    toUrl: (picture) => URL.createObjectURL(picture),
    forgetUrl: (url) => URL.revokeObjectURL(url),
  };
};
