import {
  BriefcaseIcon,
  type LucideIcon,
  PaletteIcon,
  Share2Icon,
} from 'lucide-react';

/*
 * Where each built-in preset's result is used, for the Samples tab. Keep it
 * short: a tag, a title and one line. Only what the preset really does: check
 * sizes and formats against the preset and the rendered sample before
 * changing a tip. A preset missing here still shows, under "More presets".
 */

export type SampleUse = {
  presetId: string;
  /** Where it goes, shown as a tag on the picture. */
  tag: string;
  /** The job, in a few words. */
  title: string;
  /** Why this preset suits the job, in one short line. */
  tip: string;
};

export type SampleSection = {
  id: string;
  title: string;
  icon: LucideIcon;
  uses: SampleUse[];
};

export const SAMPLE_SECTIONS: SampleSection[] = [
  {
    id: 'social',
    title: 'Social media',
    icon: Share2Icon,
    uses: [
      {
        presetId: 'instagram-post',
        tag: 'Instagram',
        title: 'Feed post',
        tip: 'A 4:5 portrait fills more of the feed.',
      },
      {
        presetId: 'y2k-story',
        tag: 'Instagram · Facebook',
        title: 'Story',
        tip: 'Full-screen 9:16. Keep text off the top and bottom.',
      },
      {
        presetId: 'video-thumbnail',
        tag: 'YouTube',
        title: 'Video thumbnail',
        tip: 'The 1280×720 size YouTube asks for.',
      },
      {
        presetId: 'profile-picture',
        tag: 'Any app',
        title: 'Profile picture',
        tip: 'See the circle crop others will see.',
      },
    ],
  },
  {
    id: 'work',
    title: 'Selling and sending',
    icon: BriefcaseIcon,
    uses: [
      {
        presetId: 'product-listing',
        tag: 'Online shop',
        title: 'Product photo',
        tip: 'Square and under 500 KB for fast pages.',
      },
      {
        presetId: 'email-friendly',
        tag: 'Email',
        title: 'Attachment',
        tip: 'Under 300 KB, so it opens fast on a phone.',
      },
      {
        presetId: 'web-ready',
        tag: 'Website · Blog',
        title: 'Page image',
        tip: 'A small WebP, at most 1920 px wide.',
      },
      {
        presetId: 'safe-to-share',
        tag: 'Chats · Marketplaces',
        title: 'Share privately',
        tip: 'No location or camera details, at most 2048 px.',
      },
    ],
  },
  {
    id: 'looks',
    title: 'Looks',
    icon: PaletteIcon,
    uses: [
      {
        presetId: 'vintage-memory',
        tag: 'Throwback',
        title: 'Instant print',
        tip: 'Film color, a frame and a date stamp.',
      },
      {
        presetId: 'old-photograph',
        tag: 'Albums · Cards',
        title: 'Old photograph',
        tip: 'Sepia print on a cream border.',
      },
      {
        presetId: 'retro-tape',
        tag: 'Stories · Chats',
        title: 'Party recap',
        tip: 'A paused VHS frame with a date.',
      },
      {
        presetId: 'moody-black-and-white',
        tag: 'Portraits · Street',
        title: 'Moody black & white',
        tip: 'Deep contrast and fine grain.',
      },
      {
        presetId: 'cinematic',
        tag: 'Covers · Banners',
        title: 'Movie still',
        tip: 'A 2.39:1 widescreen crop with a film grade.',
      },
      {
        presetId: 'travel-pop',
        tag: 'Travel',
        title: 'Holiday photos',
        tip: 'Clears haze, adds color and detail.',
      },
      {
        presetId: 'dreamy-glow',
        tag: 'Portraits · Couples',
        title: 'Soft glow',
        tip: 'Bright, soft tones with a pink light leak.',
      },
    ],
  },
];
