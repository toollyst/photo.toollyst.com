'use client';

import { DENOISE_TOOL, NOISE_TOOL, SHARPEN_TOOL } from '@photo/doc';

import { AiNoise } from '../../../shared/ui/ai-noise';
import { EdgesButton } from '../../../shared/ui/edges-button';
import { SeeAt100 } from '../../../shared/ui/see-at-100';

/*
 * What Sharpness and Noise have besides their sliders: both are judged at
 * 100 %, the edges Masking keeps to are shown, and the noise can go to a
 * model.
 */

const SHARPNESS = { own: [SHARPEN_TOOL] };
const NOISE = { own: [DENOISE_TOOL, NOISE_TOOL] };

export const SharpnessLead = ({ photoId }: { photoId: string }) => (
  <SeeAt100 photoId={photoId} of={SHARPNESS} />
);

export const OwnEdges = ({ photoId }: { photoId: string }) => (
  <EdgesButton photoId={photoId} />
);

export const NoiseLead = ({ photoId }: { photoId: string }) => (
  <>
    <SeeAt100 photoId={photoId} of={NOISE} />
    <AiNoise photoId={photoId} />
  </>
);
