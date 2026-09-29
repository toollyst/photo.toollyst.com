import { Share2Icon } from 'lucide-react';

import { defineTool, FULL_RECT, prop } from '@/engine';

const PRESETS = [
  {
    id: 'instagram-square',
    label: 'Instagram post, square',
    width: 1080,
    height: 1080,
  },
  {
    id: 'instagram-portrait',
    label: 'Instagram post, portrait',
    width: 1080,
    height: 1350,
  },
  {
    id: 'instagram-landscape',
    label: 'Instagram post, landscape',
    width: 1080,
    height: 566,
  },
  {
    id: 'story',
    label: 'Story or Reel (Instagram, TikTok)',
    width: 1080,
    height: 1920,
  },
  {
    id: 'youtube-thumbnail',
    label: 'YouTube thumbnail',
    width: 1280,
    height: 720,
  },
  {
    id: 'youtube-banner',
    label: 'YouTube channel banner',
    width: 2560,
    height: 1440,
  },
  { id: 'x-post', label: 'X post', width: 1600, height: 900 },
  { id: 'x-header', label: 'X header', width: 1500, height: 500 },
  {
    id: 'facebook-post',
    label: 'Facebook post or link preview',
    width: 1200,
    height: 630,
  },
  { id: 'facebook-cover', label: 'Facebook cover', width: 851, height: 315 },
  { id: 'linkedin-post', label: 'LinkedIn post', width: 1200, height: 627 },
  { id: 'linkedin-banner', label: 'LinkedIn banner', width: 1584, height: 396 },
  { id: 'pinterest-pin', label: 'Pinterest pin', width: 1000, height: 1500 },
] as const;

const presetOf = (id: unknown) =>
  PRESETS.find((preset) => preset.id === id) ?? PRESETS[0];

export const socialMediaSize = defineTool({
  id: 'social-media-size',
  slug: 'social-media-size',
  name: 'Resize for Social Media',
  description:
    'Fit a photo to the exact size Instagram, TikTok, YouTube, X, Facebook, LinkedIn or Pinterest expects. Crop to fill, or keep the whole photo with padding.',
  category: 'edit',
  icon: Share2Icon,
  keywords: [
    'instagram',
    'story',
    'tiktok',
    'youtube thumbnail',
    'x',
    'twitter',
    'facebook',
    'linkedin',
    'pinterest',
    'post size',
  ],
  layers: [
    { id: 'crop', kind: 'crop' },
    { id: 'size', kind: 'resize', props: { mode: 'exact', fill: 'cover' } },
  ],
  fields: {
    preset: {
      prop: prop.select({
        label: 'Size',
        default: PRESETS[0].id,
        options: PRESETS.map((preset) => ({
          value: preset.id,
          label: `${preset.label} · ${preset.width}×${preset.height}`,
        })),
      }),
      apply: (value, set) => {
        const preset = presetOf(value);
        set('crop.aspect', `${preset.width}:${preset.height}`);
        set('size.width', preset.width);
        set('size.height', preset.height);
      },
    },
    fit: {
      prop: prop.select({
        label: 'Fit',
        default: 'crop',
        options: [
          { value: 'crop', label: 'Crop to fill' },
          { value: 'pad', label: 'Fit with padding' },
        ],
      }),
      apply: (value, set) => {
        if (value !== 'pad') return;
        set('crop.aspect', 'free');
        set('crop.area', FULL_RECT);
        set('size.fill', 'contain');
      },
    },
    area: {
      bind: 'crop.area',
      hint: 'Drag the frame on the photo to choose what stays in.',
      visible: (values) => values.fit !== 'pad',
    },
    background: {
      bind: 'size.background',
      visible: (values) => values.fit === 'pad',
    },
  },
  summarize: (values) => {
    const preset = presetOf(values.preset);
    return `${preset.label} · ${preset.width}×${preset.height}`;
  },
});
