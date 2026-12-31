'use client';

import {
  ownIndex,
  ownStepsOf,
  POINT_COLOR_TOOL,
  pickPointColor,
} from '@photo/doc';
import {
  type Photo,
  putDown,
  type ToolStageProps,
  translate,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { hexOfRgb } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { useEffect, useRef, useState } from 'react';

import type { Place } from '../../../shared/lib/stage/stage-places';
import { colorRead, useStepColor } from '../../../shared/lib/step-color';
import {
  isColorlessProfile,
  isPickGrayed,
  useColorView,
} from '../../../shared/model/stage/color-view';
import { useTarget } from '../../../shared/model/stage/looking';
import { triedHeld } from '../../../shared/model/tools/held';
import { Dropper } from '../../../shared/ui/color/dropper';

const say = (title: string, description?: string) =>
  toast.add({ type: 'info', title, description });

/** The dropper of Point color over the photo: where it is let go, that color is picked. */
export function PointPickStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Stage photo={photo} /> : null;
}

/** The step whose picture comes into place `index`. */
const before = ({ steps }: Photo, index: number) =>
  steps[index - 1]?.id ?? 'source';

function Stage({ photo }: { photo: Photo }) {
  const t = useT();
  const { target } = useTarget(photo);
  const again = useColorView((s) => s.again);
  const laid =
    target.kind === 'step' && target.step.toolId === POINT_COLOR_TOOL
      ? target.step
      : null;
  const own = ownStepsOf(photo, POINT_COLOR_TOOL);
  /** The color picked again; none for a new one. */
  const into = laid ?? own.find(({ id }) => id === again);
  const color = useStepColor(
    photo,
    before(
      photo,
      into ? photo.steps.indexOf(into) : ownIndex(photo, POINT_COLOR_TOOL),
    ),
    !laid,
  );
  const [busy, setBusy] = useState(false);
  // Put down while the color is on its way (Escape): it isn't picked.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const pick = async (place: Place) => {
    if (into?.locked) {
      triedHeld();
      putDown(photo.id);
      return;
    }
    if (!into && isPickGrayed(photo)) {
      say(
        translate(
          'The photo is in black and white: there is no color to change here.',
        ),
      );
      putDown(photo.id);
      return;
    }
    if (!laid && isColorlessProfile(photo)) {
      say(
        translate('The profile is black and white, so there is no color.'),
        translate('Pick another profile, on the line of Light.'),
      );
      return;
    }
    const press = color.read(place);
    if (press instanceof Promise) setBusy(true);
    const read = await press;
    if (!here.current) return;
    setBusy(false);
    const seen = colorRead(
      read,
      translate(
        'The photo’s color is of the empty canvas. Select what is on it and add Point color over it.',
      ),
    );
    // Refused, it stays in hand for another place.
    if (!seen) return;
    const hex = hexOfRgb(seen);
    const picked = usePhotoStore
      .getState()
      .edit(photo.id, (now, others) =>
        pickPointColor(now, hex, { into: into?.id, others }),
      );
    if (picked && !laid) useColorView.setState({ point: picked });
    putDown(photo.id);
  };

  return (
    <Dropper
      picture={color.picture}
      label={t('Pick a color on the photo')}
      busy={busy}
      onPick={pick}
    />
  );
}
