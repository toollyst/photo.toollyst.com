'use client';

import {
  DEBLUR_TOOL,
  DENOISE_TOOL,
  NOISE_TOOL,
  SHARPEN_TOOL,
} from '@photo/doc';
import { msg, useT } from '@photo/editor';

import { AI_NOISE, AI_SHAKE } from '../../../shared/model/own-model';
import { EdgesButton } from '../../../shared/ui/edges-button';
import { OwnModelSwitch } from '../../../shared/ui/own-model';
import { SeeAt100 } from '../../../shared/ui/see-at-100';

/*
 * What Sharpness and Noise have besides their sliders: both are judged at
 * 100 %, the edges Masking keeps to are shown, and the noise can go to a
 * model.
 */

const SHARPNESS = { own: [SHARPEN_TOOL] };
const NOISE = { own: [DENOISE_TOOL, NOISE_TOOL] };
const SHAKE = { own: [DEBLUR_TOOL] };

export const SharpnessLead = ({ photoId }: { photoId: string }) => (
  <SeeAt100 photoId={photoId} of={SHARPNESS} />
);

export const OwnEdges = ({ photoId }: { photoId: string }) => (
  <EdgesButton photoId={photoId} />
);

export const NoiseLead = ({ photoId }: { photoId: string }) => (
  <>
    <SeeAt100 photoId={photoId} of={NOISE} />
    <OwnModelSwitch
      model={AI_NOISE}
      photoId={photoId}
      blankWords={msg(
        'There is no photo under the layers to take noise out of.',
      )}
    />
  </>
);

export function ShakeLead({ photoId }: { photoId: string }) {
  const t = useT();
  return (
    <>
      <SeeAt100 photoId={photoId} of={SHAKE} />
      <OwnModelSwitch
        model={AI_SHAKE}
        photoId={photoId}
        blankWords={msg('There is no photo under the layers to make sharp.')}
      >
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'For a photo a shaking hand or a moving thing blurred. One out of focus stays so.',
          )}
        </p>
      </OwnModelSwitch>
    </>
  );
}
