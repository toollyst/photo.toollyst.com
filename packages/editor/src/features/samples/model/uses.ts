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
import { msg } from '../../../shared/i18n';

/*
 * Where each built-in preset's result is used, for the Samples tab. Keep it
 * short: a tag, a title and one line. Only what the preset really does: check
 * sizes and formats against the preset and the rendered sample before
 * changing a tip. A preset missing here still shows, under "More presets".
 * The texts are English, marked with `msg()`; whoever shows one says it in
 * the reader's language.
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
    title: msg('Social media'),
    short: msg('Social'),
    icon: Share2Icon,
    uses: [
      {
        presetId: 'instagram-post',
        tag: 'Instagram',
        title: msg('Feed post'),
        tip: msg('A 4:5 portrait fills more of the feed.'),
      },
      {
        presetId: 'y2k-story',
        tag: 'Instagram · Facebook',
        title: msg('Story'),
        tip: msg('Full-screen 9:16. Keep text off the top and bottom.'),
      },
      {
        presetId: 'video-thumbnail',
        tag: 'YouTube',
        title: msg('Video thumbnail'),
        tip: msg('The 1280×720 size YouTube asks for.'),
      },
      {
        presetId: 'profile-picture',
        tag: msg('Any app'),
        title: msg('Profile picture'),
        tip: msg('See the circle crop others will see.'),
      },
    ],
  },
  {
    id: 'work',
    title: msg('Selling and sending'),
    short: msg('Selling'),
    icon: BriefcaseIcon,
    uses: [
      {
        presetId: 'product-listing',
        tag: msg('Online shop'),
        title: msg('Product photo'),
        tip: msg('Square and under 500 KB for fast pages.'),
      },
      {
        presetId: 'email-friendly',
        tag: msg('Email'),
        title: msg('Attachment'),
        tip: msg('Under 300 KB, so it opens fast on a phone.'),
      },
      {
        presetId: 'web-ready',
        tag: msg('Website · Blog'),
        title: msg('Page image'),
        tip: msg('A small WebP, at most 1920 px wide.'),
      },
      {
        presetId: 'safe-to-share',
        tag: msg('Chats · Marketplaces'),
        title: msg('Share privately'),
        tip: msg('No location or camera details, at most 2048 px.'),
      },
    ],
  },
  {
    id: 'backgrounds',
    title: msg('Backgrounds'),
    short: msg('Backgrounds'),
    icon: ScissorsIcon,
    uses: [
      {
        presetId: 'white-background',
        tag: msg('Marketplace'),
        title: msg('White background'),
        tip: msg('The product on plain white, as marketplaces ask.'),
        example: example(
          'white-background',
          { width: 1067, height: 1600, type: 'image/jpeg', size: 96790 },
          170514,
        ),
      },
      {
        presetId: 'id-photo',
        tag: msg('Passport · Visa'),
        title: msg('ID photo'),
        tip: msg('White background, cut to 35 × 45 mm at 300 dpi.'),
        example: example(
          'id-photo',
          { width: 413, height: 531, type: 'image/jpeg', size: 42456 },
          216365,
        ),
      },
      {
        presetId: 'portrait-mode',
        tag: msg('Portraits'),
        title: msg('Portrait mode'),
        tip: msg('The background blurred, the person kept sharp.'),
        example: example(
          'portrait-mode',
          { width: 1200, height: 800, type: 'image/jpeg', size: 135144 },
          179746,
        ),
      },
      {
        presetId: 'subject-pop',
        tag: msg('Portraits · Products'),
        title: msg('Make the subject pop'),
        tip: msg(
          'The background darker and duller; the subject stays as it is.',
        ),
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
    title: msg('Looks'),
    short: msg('Looks'),
    icon: PaletteIcon,
    uses: [
      {
        presetId: 'vintage-memory',
        tag: msg('Throwback'),
        title: msg('Instant print'),
        tip: msg('Film color, a frame and a date stamp.'),
      },
      {
        presetId: 'old-photograph',
        tag: msg('Albums · Cards'),
        title: msg('Old photograph'),
        tip: msg('Sepia print on a cream border.'),
      },
      {
        presetId: 'retro-tape',
        tag: msg('Stories · Chats'),
        title: msg('Party recap'),
        tip: msg('A paused VHS frame with a date.'),
      },
      {
        presetId: 'moody-black-and-white',
        tag: msg('Portraits · Street'),
        title: msg('Moody black & white'),
        tip: msg('Deep contrast and fine grain.'),
      },
      {
        presetId: 'cinematic',
        tag: msg('Covers · Banners'),
        title: msg('Movie still'),
        tip: msg('A 2.39:1 widescreen crop with a film grade.'),
      },
      {
        presetId: 'travel-pop',
        tag: msg('Travel'),
        title: msg('Holiday photos'),
        tip: msg('Clears haze, adds color and detail.'),
      },
      {
        presetId: 'dreamy-glow',
        tag: msg('Portraits · Couples'),
        title: msg('Soft glow'),
        tip: msg('Bright, soft tones with a pink light leak.'),
      },
    ],
  },
  {
    id: 'recipes',
    title: msg('Light & color recipes'),
    short: msg('Light & color'),
    icon: SlidersHorizontalIcon,
    compare: true,
    uses: [
      {
        presetId: 'backlit-rescue',
        tag: msg('Sunsets · Backlit'),
        title: msg('Recover dark shadows'),
        tip: msg(
          'Shadows +60, highlights −40: the land and the sky both show.',
        ),
      },
      {
        presetId: 'golden-hour',
        tag: msg('Travel · Landscapes'),
        title: msg('Warm golden light'),
        tip: msg('Warmth +35, purples turned pink, and richer oranges.'),
      },
      {
        presetId: 'teal-and-orange',
        tag: msg('Covers · Reels'),
        title: msg('Film color grade'),
        tip: msg(
          'Blues and purples turned toward teal, warm tones kept orange.',
        ),
      },
      {
        presetId: 'color-splash',
        tag: msg('Posters · Art'),
        title: msg('Keep only warm colors'),
        tip: msg('Saturation −100 on every color but red, orange and yellow.'),
      },
      {
        presetId: 'matte-fade',
        tag: msg('Lifestyle · Film'),
        title: msg('Matte film fade'),
        tip: msg(
          'Blacks lifted on the curve, a soft S, and blue in the shadows.',
        ),
      },
      {
        presetId: 'cross-process',
        tag: msg('Fashion · Street'),
        title: msg('Cross-processed film'),
        tip: msg(
          'A LUT: contrasty reds, green highlights, blue-washed blacks.',
        ),
      },
      {
        presetId: 'sky-pop',
        tag: msg('Landscapes · Travel'),
        title: msg('Deeper sky'),
        tip: msg(
          'Exposure −25, saturation +30 on top, fading out by the middle.',
        ),
      },
      {
        presetId: 'spotlight',
        tag: msg('Portraits · Products'),
        title: msg('Spotlight the middle'),
        tip: msg('Exposure −45 outside a soft oval mask.'),
      },
    ],
  },
  {
    id: 'graphics',
    title: msg('Text & graphics'),
    short: msg('Text'),
    icon: LayersIcon,
    uses: [
      {
        presetId: 'cover-title',
        tag: msg('Blog · Pinterest'),
        title: msg('Cover title'),
        tip: msg('Dimmed 35% so a big title stands out. Drag it anywhere.'),
      },
      {
        presetId: 'sale-badge',
        tag: msg('Online shop'),
        title: msg('Sale badge'),
        tip: msg('A tilted badge you can move, resize and retype.'),
      },
      {
        presetId: 'caption-bar',
        tag: msg('YouTube · Reels'),
        title: msg('Caption bar'),
        tip: msg('A 60% dark band keeps the caption readable.'),
      },
      {
        presetId: 'quote-card',
        tag: msg('Instagram · Blog'),
        title: msg('Quote card'),
        tip: msg('Darkened 45% under serif type. Type your quote.'),
      },
      {
        presetId: 'lower-third',
        tag: msg('YouTube · Events'),
        title: msg('Lower third'),
        tip: msg('A dark strip with a red accent and a name on it.'),
      },
      {
        presetId: 'watermarked',
        tag: msg('Portfolio'),
        title: msg('Watermark'),
        tip: msg('Your name at 70%, small, bottom right.'),
      },
      {
        presetId: 'shop-promo',
        tag: msg('Online shop · Batch'),
        title: msg('Product promo'),
        tip: msg(
          'Three layers: a badge, a price and your shop. Every photo gets them.',
        ),
      },
    ],
  },
  {
    id: 'design',
    title: msg('Design'),
    short: msg('Design'),
    icon: PenToolIcon,
    uses: [
      {
        presetId: 'event-poster',
        tag: msg('Instagram · Events'),
        title: msg('Event poster'),
        tip: msg(
          '1080×1350, Bebas Neue title, wrapped details, date on a star.',
        ),
      },
      {
        presetId: 'thumbnail-callout',
        tag: 'YouTube',
        title: msg('Thumbnail callout'),
        tip: msg('1280×720 with a speech bubble and an arrow you can move.'),
      },
      {
        presetId: 'review-card',
        tag: msg('Instagram · Shop'),
        title: msg('Review card'),
        tip: msg('A 1080×1080 square: five stars and your rating on a band.'),
      },
      {
        presetId: 'event-ticket',
        tag: msg('Instagram · Events'),
        title: msg('Event ticket'),
        tip: msg('A ticket shape made with Combine shapes. Type your event.'),
      },
      {
        presetId: 'sunset-banner',
        tag: msg('Instagram · Events'),
        title: msg('Sunset banner'),
        tip: msg('A gradient of four colors, purple to gold. Type your title.'),
      },
      {
        presetId: 'sticker-title',
        tag: 'YouTube',
        title: msg('Sticker title'),
        tip: msg(
          'An outline and a drop shadow from the layer’s style: type any word.',
        ),
      },
      {
        presetId: 'business-card',
        tag: msg('Print · 2 sides'),
        title: msg('Business card'),
        tip: msg(
          'Front and back as artboards: a file per side, or a two-page PDF.',
        ),
      },
    ],
  },
];
