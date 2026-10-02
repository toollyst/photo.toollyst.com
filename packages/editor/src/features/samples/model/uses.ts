import {
  BriefcaseIcon,
  LayersIcon,
  type LucideIcon,
  PaletteIcon,
  PenToolIcon,
  ScissorsIcon,
  Share2Icon,
  SlidersHorizontalIcon,
} from 'lucide-react';

import { cdnConfig } from '../../../shared/config/cdn';

/*
 * Where each built-in preset's result is used, for the Samples tab. Keep it
 * short: a tag, a title and one line. Only what the preset really does: check
 * sizes and formats against the preset and the rendered sample before
 * changing a tip. A preset missing here still shows, under "More presets".
 */

/**
 * A photo of its own and the preset's result, both made ahead and served from
 * our assets CDN. For presets that run a model: the tab never runs one
 * unasked, and they need a subject the drawn sample doesn't have.
 */
export type SampleExample = {
  /** The photo a card opens, with the preset applied. */
  source: string;
  /** A small preview of the result. */
  preview: string;
  /** What the preset saves from `source`. */
  output: { width: number; height: number; type: string; size: number };
  /** The size of `source`, for the change in file size. */
  sourceSize: number;
};

const example = (
  name: string,
  output: SampleExample['output'],
  sourceSize: number,
  /** Another example's photo, when this preset is shown on the same one. */
  sourceOf = name,
): SampleExample => ({
  source: `${cdnConfig.assets}/photo/samples/${sourceOf}-source.jpg`,
  preview: `${cdnConfig.assets}/photo/samples/${name}-result.webp`,
  output,
  sourceSize,
});

export type SampleUse = {
  presetId: string;
  /** Where it goes, shown as a tag on the picture. */
  tag: string;
  /** The job, in a few words. */
  title: string;
  /** Why this preset suits the job, in one short line. */
  tip: string;
  example?: SampleExample;
};

export type SampleSection = {
  id: string;
  title: string;
  /** A tab name for Quick view's recipe list. */
  short: string;
  icon: LucideIcon;
  /** Shows the original on each card's left half: for recipes, the change is the point. */
  compare?: boolean;
  uses: SampleUse[];
};

export const SAMPLE_SECTIONS: SampleSection[] = [
  {
    id: 'social',
    title: 'Social media',
    short: 'Social',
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
    short: 'Selling',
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
    id: 'backgrounds',
    title: 'Backgrounds',
    short: 'Backgrounds',
    icon: ScissorsIcon,
    uses: [
      {
        presetId: 'white-background',
        tag: 'Marketplace',
        title: 'White background',
        tip: 'The product on plain white, as marketplaces ask.',
        example: example(
          'white-background',
          { width: 1067, height: 1600, type: 'image/jpeg', size: 96790 },
          170514,
        ),
      },
      {
        presetId: 'id-photo',
        tag: 'Passport · Visa',
        title: 'ID photo',
        tip: 'White background, cut to 35 × 45 mm at 300 dpi.',
        example: example(
          'id-photo',
          { width: 413, height: 531, type: 'image/jpeg', size: 42456 },
          216365,
        ),
      },
      {
        presetId: 'portrait-mode',
        tag: 'Portraits',
        title: 'Portrait mode',
        tip: 'The background blurred, the person kept sharp.',
        example: example(
          'portrait-mode',
          { width: 1200, height: 800, type: 'image/jpeg', size: 135144 },
          179746,
        ),
      },
      {
        presetId: 'subject-pop',
        tag: 'Portraits · Products',
        title: 'Make the subject pop',
        tip: 'The background darker and duller; the subject stays as it is.',
        example: example(
          'subject-pop',
          { width: 1200, height: 800, type: 'image/jpeg', size: 185790 },
          179746,
          'portrait-mode',
        ),
      },
    ],
  },
  {
    id: 'looks',
    title: 'Looks',
    short: 'Looks',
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
  {
    id: 'recipes',
    title: 'Light & color recipes',
    short: 'Light & color',
    icon: SlidersHorizontalIcon,
    compare: true,
    uses: [
      {
        presetId: 'backlit-rescue',
        tag: 'Sunsets · Backlit',
        title: 'Recover dark shadows',
        tip: 'Shadows +60, highlights −40: the land and the sky both show.',
      },
      {
        presetId: 'golden-hour',
        tag: 'Travel · Landscapes',
        title: 'Warm golden light',
        tip: 'Warmth +35, purples turned pink, and richer oranges.',
      },
      {
        presetId: 'teal-and-orange',
        tag: 'Covers · Reels',
        title: 'Film color grade',
        tip: 'Blues and purples turned toward teal, warm tones kept orange.',
      },
      {
        presetId: 'color-splash',
        tag: 'Posters · Art',
        title: 'Keep only warm colors',
        tip: 'Saturation −100 on every color but red, orange and yellow.',
      },
      {
        presetId: 'matte-fade',
        tag: 'Lifestyle · Film',
        title: 'Matte film fade',
        tip: 'Blacks lifted on the curve, a soft S, and blue in the shadows.',
      },
      {
        presetId: 'cross-process',
        tag: 'Fashion · Street',
        title: 'Cross-processed film',
        tip: 'A LUT: contrasty reds, green highlights, blue-washed blacks.',
      },
      {
        presetId: 'sky-pop',
        tag: 'Landscapes · Travel',
        title: 'Deeper sky',
        tip: 'Exposure −25, saturation +30 on top, fading out by the middle.',
      },
      {
        presetId: 'spotlight',
        tag: 'Portraits · Products',
        title: 'Spotlight the middle',
        tip: 'Exposure −45 outside a soft oval mask.',
      },
    ],
  },
  {
    id: 'graphics',
    title: 'Text & graphics',
    short: 'Text',
    icon: LayersIcon,
    uses: [
      {
        presetId: 'cover-title',
        tag: 'Blog · Pinterest',
        title: 'Cover title',
        tip: 'Dimmed 35% so a big title stands out. Drag it anywhere.',
      },
      {
        presetId: 'sale-badge',
        tag: 'Online shop',
        title: 'Sale badge',
        tip: 'A tilted badge you can move, resize and retype.',
      },
      {
        presetId: 'caption-bar',
        tag: 'YouTube · Reels',
        title: 'Caption bar',
        tip: 'A 60% dark band keeps the caption readable.',
      },
      {
        presetId: 'quote-card',
        tag: 'Instagram · Blog',
        title: 'Quote card',
        tip: 'Darkened 45% under serif type. Type your quote.',
      },
      {
        presetId: 'lower-third',
        tag: 'YouTube · Events',
        title: 'Lower third',
        tip: 'A dark strip with a red accent and a name on it.',
      },
      {
        presetId: 'watermarked',
        tag: 'Portfolio',
        title: 'Watermark',
        tip: 'Your name at 70%, small, bottom right.',
      },
      {
        presetId: 'shop-promo',
        tag: 'Online shop · Batch',
        title: 'Product promo',
        tip: 'Three layers: a badge, a price and your shop. Every photo gets them.',
      },
    ],
  },
  {
    id: 'design',
    title: 'Design',
    short: 'Design',
    icon: PenToolIcon,
    uses: [
      {
        presetId: 'event-poster',
        tag: 'Instagram · Events',
        title: 'Event poster',
        tip: '1080×1350, Bebas Neue title, wrapped details, date on a star.',
      },
      {
        presetId: 'thumbnail-callout',
        tag: 'YouTube',
        title: 'Thumbnail callout',
        tip: '1280×720 with a speech bubble and an arrow you can move.',
      },
      {
        presetId: 'review-card',
        tag: 'Instagram · Shop',
        title: 'Review card',
        tip: 'A 1080×1080 square: five stars and your rating on a band.',
      },
    ],
  },
];
