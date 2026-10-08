import {
  definePreset,
  encodeLut,
  type Knobs,
  lutFromFunction,
  type PresetDefinition,
  type PresetStep,
} from '@photo/engine';
import {
  ApertureIcon,
  BadgePercentIcon,
  CaptionsIcon,
  ClapperboardIcon,
  CloudIcon,
  CloudSunIcon,
  ContactRoundIcon,
  CopyrightIcon,
  FilmIcon,
  FlaskConicalIcon,
  GlobeIcon,
  HeadingIcon,
  HeartIcon,
  HourglassIcon,
  IdCardIcon,
  MailIcon,
  MessageSquareIcon,
  MonitorPlayIcon,
  MoonStarIcon,
  MountainIcon,
  PaintBucketIcon,
  PaintbrushIcon,
  PartyPopperIcon,
  PlaneIcon,
  QuoteIcon,
  RainbowIcon,
  ShieldCheckIcon,
  ShoppingBagIcon,
  SmartphoneIcon,
  SparkleIcon,
  SparklesIcon,
  StarIcon,
  StickerIcon,
  StoreIcon,
  SunDimIcon,
  TicketIcon,
  TvMinimalIcon,
  UserRoundIcon,
  VideoIcon,
  WavesIcon,
} from 'lucide-react';

import { getLayerPreset } from '../layer-presets';

/**
 * A ready-made layer as recipe steps: its own layer step, then what is on
 * it, all on one layer named for it. `knobs` pins settings of its items, by
 * their place in the layer (bottom first).
 */
function onLayer(id: string, knobs: Record<number, Knobs> = {}): PresetStep[] {
  const preset = getLayerPreset(id);
  if (!preset) throw new Error(`No ready-made layer "${id}".`);
  return [
    {
      toolId: 'layer:board',
      board: preset.name,
      ...(preset.values ? { values: preset.values } : {}),
    },
    ...preset.items.map((item, index) => ({
      ...item,
      board: preset.name,
      ...(knobs[index] ? { knobs: knobs[index] } : {}),
    })),
  ];
}

/**
 * A business card's two sides on one canvas, 1050 × 600 px each (3.5 × 2
 * in at 300 dpi), 100 px apart: the photo is the front, the back is beside
 * it. Boxes are given in pixels of that canvas.
 */
const CARD_CANVAS = { width: 2200, height: 600 };
const onCard = (x: number, y: number, width: number, height: number) => ({
  x: x / CARD_CANVAS.width,
  y: y / CARD_CANVAS.height,
  width: width / CARD_CANVAS.width,
  height: height / CARD_CANVAS.height,
  rotation: 0,
});

/** S-curve contrast that keeps black and white where they are. */
const smooth = (v: number) => v * v * (3 - 2 * v);

/**
 * Cross-processed slide film as a LUT made in code: contrasty red, green
 * pushed in the highlights, and blue that never reaches black or white.
 */
const CROSS_PROCESS = encodeLut(
  lutFromFunction((r, g, b) => [
    0.04 + 0.96 * (0.4 * r + 0.6 * smooth(r)),
    0.02 + 0.98 * g ** 0.85,
    0.16 + 0.62 * b,
  ]),
);

/**
 * Built-in presets: common jobs as ready-made steps. Values use each tool's
 * field keys; anything left out keeps the tool's default.
 */
export const presets: readonly PresetDefinition[] = [
  definePreset({
    id: 'instagram-post',
    name: 'Instagram Post',
    description:
      'A 4:5 portrait post with a little punch, sharpened and compressed for upload.',
    icon: SmartphoneIcon,
    steps: [
      { toolId: 'social-media-size', values: { preset: 'instagram-portrait' } },
      {
        toolId: 'adjust-colors',
        values: { contrast: 8, vibrance: 15 },
        knobs: { vibrance: { label: 'Color pop', ends: ['Muted', 'Vivid'] } },
      },
      { toolId: 'sharpen-image', values: { amount: 50, radius: 0.8 } },
      {
        toolId: 'compress-image',
        values: { quality: 85, format: 'image/jpeg' },
      },
    ],
  }),
  definePreset({
    id: 'web-ready',
    name: 'Web Ready',
    description:
      'At most 1920 px, lightly sharpened and saved as a small WebP.',
    icon: GlobeIcon,
    steps: [
      {
        toolId: 'resize-image',
        values: { mode: 'longest', longest: 1920, enlarge: false },
      },
      { toolId: 'sharpen-image', values: { amount: 40, radius: 0.7 } },
      {
        toolId: 'convert-image',
        values: { format: 'image/webp', quality: 80 },
        knobs: {
          quality: { label: 'Quality', ends: ['Smaller file', 'Sharper'] },
        },
      },
    ],
  }),
  definePreset({
    id: 'white-background',
    name: 'White Background',
    description:
      'The product cut out onto plain white, at most 1600 px, as marketplaces ask.',
    icon: PaintBucketIcon,
    steps: [
      {
        toolId: 'change-background-color',
        values: { color: '#ffffff' },
        knobs: { color: { label: 'Background' } },
      },
      {
        toolId: 'resize-image',
        values: { mode: 'longest', longest: 1600, enlarge: false },
      },
    ],
  }),
  definePreset({
    id: 'id-photo',
    name: 'ID Photo',
    description:
      'A white background and the 35 × 45 mm passport size, at 300 dpi.',
    icon: IdCardIcon,
    steps: [
      { toolId: 'change-background-color', values: { color: '#ffffff' } },
      {
        toolId: 'passport-photo',
        values: { document: '35x45' },
        knobs: { document: { label: 'Document' } },
      },
    ],
  }),
  definePreset({
    id: 'portrait-mode',
    name: 'Portrait Mode',
    description:
      'The background softly blurred so the person stands out, with a touch more color.',
    icon: ApertureIcon,
    steps: [
      {
        toolId: 'blur-background',
        values: { blur: 2.5 },
        knobs: {
          blur: { label: 'Background blur', ends: ['Light', 'Strong'] },
        },
      },
      { toolId: 'adjust-colors', values: { vibrance: 12 } },
    ],
  }),
  definePreset({
    id: 'safe-to-share',
    name: 'Safe to Share',
    description:
      'At most 2048 px and saved without location, camera or date details.',
    icon: ShieldCheckIcon,
    steps: [
      {
        toolId: 'resize-image',
        values: { mode: 'longest', longest: 2048, enlarge: false },
        knobs: { longest: { label: 'Longest side' } },
      },
      { toolId: 'remove-metadata', values: { quality: 85 } },
    ],
  }),
  definePreset({
    id: 'vintage-memory',
    name: 'Vintage Memory',
    description:
      'Faded film color, dark corners and a date stamp, in an instant-print frame.',
    icon: HeartIcon,
    steps: [
      {
        // The film look has its own dark corners: no second vignette on top.
        toolId: 'film-effect',
        values: { look: 'vintage', vignette: 35 },
        knobs: { vignette: { label: 'Dark corners', ends: ['None', 'Heavy'] } },
      },
      { toolId: 'date-stamp', knobs: { text: { label: 'Date' } } },
      { toolId: 'polaroid-frame' },
    ],
  }),
  definePreset({
    id: 'y2k-story',
    name: 'Y2K Story',
    description:
      'A 9:16 story with the early 2000s digicam look and a date stamp.',
    icon: PartyPopperIcon,
    steps: [
      { toolId: 'social-media-size', values: { preset: 'story' } },
      {
        toolId: 'y2k-digicam',
        knobs: {
          temperature: { label: 'Color cast', ends: ['Cooler', 'Warmer'] },
        },
      },
    ],
  }),
  definePreset({
    id: 'profile-picture',
    name: 'Profile Picture',
    description: 'A round crop at 800 px with a touch of brightness and color.',
    icon: UserRoundIcon,
    steps: [
      { toolId: 'circle-crop' },
      {
        toolId: 'resize-image',
        values: { mode: 'longest', longest: 800, enlarge: false },
      },
      {
        toolId: 'adjust-colors',
        values: { brightness: 5, vibrance: 10 },
        knobs: {
          brightness: { label: 'Brightness', ends: ['Darker', 'Brighter'] },
        },
      },
    ],
  }),
  definePreset({
    id: 'product-listing',
    name: 'Product Listing',
    description: 'A bright, crisp square photo under 500 KB for marketplaces.',
    icon: ShoppingBagIcon,
    steps: [
      { toolId: 'crop-image', values: { aspect: '1:1' } },
      {
        toolId: 'adjust-colors',
        values: { exposure: 8, contrast: 10, temperature: -4 },
        knobs: {
          exposure: { label: 'Brightness', ends: ['Darker', 'Brighter'] },
        },
      },
      { toolId: 'sharpen-image', values: { amount: 60 } },
      {
        toolId: 'compress-to-size',
        values: { targetKB: 500 },
        knobs: { targetKB: { label: 'Size limit' } },
      },
    ],
  }),
  definePreset({
    id: 'moody-black-and-white',
    name: 'Moody Black & White',
    description: 'High-contrast noir with fine grain and dark corners.',
    icon: MoonStarIcon,
    steps: [
      { toolId: 'black-and-white', values: { look: 'noir', amount: 90 } },
      {
        toolId: 'add-grain',
        values: { amount: 15 },
        knobs: { amount: { label: 'Grain', ends: ['None', 'Heavy'] } },
      },
      {
        toolId: 'add-vignette',
        values: { amount: 30 },
        knobs: { amount: { label: 'Dark corners', ends: ['None', 'Heavy'] } },
      },
    ],
  }),
  definePreset({
    id: 'email-friendly',
    name: 'Email Friendly',
    description: 'At most 1600 px and under 300 KB, so it attaches anywhere.',
    icon: MailIcon,
    steps: [
      {
        toolId: 'resize-image',
        values: { mode: 'longest', longest: 1600, enlarge: false },
      },
      {
        toolId: 'compress-to-size',
        values: { targetKB: 300 },
        knobs: { targetKB: { label: 'Size limit' } },
      },
    ],
  }),
  definePreset({
    id: 'old-photograph',
    name: 'Old Photograph',
    description:
      'Sepia tones, heavy grain and faded edges on a cream border, like a print from an album.',
    icon: HourglassIcon,
    steps: [
      { toolId: 'black-and-white', values: { look: 'sepia', amount: 90 } },
      {
        toolId: 'add-grain',
        values: { amount: 40, size: 2 },
        knobs: { amount: { label: 'Grain', ends: ['None', 'Heavy'] } },
      },
      { toolId: 'add-vignette', values: { amount: 55, softness: 75 } },
      {
        toolId: 'add-border',
        values: { size: 3, color: '#f3ead7' },
        knobs: { color: { label: 'Border color' } },
      },
    ],
  }),
  definePreset({
    id: 'cinematic',
    name: 'Cinematic',
    description:
      'A 2.39:1 widescreen crop with a film grade, a little contrast and dark corners.',
    icon: ClapperboardIcon,
    steps: [
      { toolId: 'crop-image', values: { aspect: '239:100' } },
      {
        toolId: 'photo-filters',
        values: { look: 'film', amount: 80 },
        knobs: { amount: { label: 'Film grade', ends: ['Subtle', 'Strong'] } },
      },
      {
        toolId: 'adjust-colors',
        values: { contrast: 12, saturation: -8, temperature: 6 },
      },
      { toolId: 'add-vignette', values: { amount: 25 } },
    ],
  }),
  definePreset({
    id: 'retro-tape',
    name: 'Retro Tape',
    description:
      'A paused VHS frame with a PLAY label and a date in the corner.',
    icon: VideoIcon,
    steps: [
      { toolId: 'vhs-effect' },
      { toolId: 'date-stamp', knobs: { text: { label: 'Date' } } },
    ],
  }),
  definePreset({
    id: 'travel-pop',
    name: 'Travel Pop',
    description:
      'Auto-fixed tones with richer color and crisp detail for holiday shots.',
    icon: PlaneIcon,
    // One sharpen and one vibrance, both auto-enhance's own: the pin reaches
    // the real control, and nothing is done twice.
    steps: [
      {
        toolId: 'auto-enhance',
        values: { vibrance: 32, sharpen: 85 },
        knobs: { vibrance: { label: 'Color pop', ends: ['Muted', 'Vivid'] } },
      },
      { toolId: 'adjust-colors', values: { contrast: 6 } },
    ],
  }),
  definePreset({
    id: 'video-thumbnail',
    name: 'Video Thumbnail',
    description:
      'A 1280×720 thumbnail with bold, punchy color and sharp detail.',
    icon: MonitorPlayIcon,
    steps: [
      { toolId: 'social-media-size', values: { preset: 'youtube-thumbnail' } },
      // Auto-enhance's own sharpen, raised, instead of a second one.
      { toolId: 'auto-enhance', values: { sharpen: 115 } },
      {
        toolId: 'adjust-colors',
        values: { saturation: 18, contrast: 14 },
        knobs: { saturation: { label: 'Color', ends: ['Gray', 'Vivid'] } },
      },
    ],
  }),
  definePreset({
    id: 'dreamy-glow',
    name: 'Dreamy Glow',
    description:
      'Soft, bright tones with a pink glow from the corner and fine grain.',
    icon: CloudIcon,
    steps: [
      { toolId: 'adjust-colors', values: { brightness: 8, contrast: -12 } },
      {
        toolId: 'light-leak',
        values: { corner: 'top-right', color: '#ffb3c7', strength: 60 },
        knobs: {
          color: { label: 'Glow color' },
          strength: { label: 'Glow', ends: ['Faint', 'Strong'] },
        },
      },
      { toolId: 'add-grain', values: { amount: 12 } },
    ],
  }),
  // Light and color recipes: the new tools, set the way a photo editor would.
  definePreset({
    id: 'backlit-rescue',
    name: 'Backlit Rescue',
    description:
      'Lifts dark land and faces against a bright sky, and pulls the sky back so both show.',
    icon: SunDimIcon,
    steps: [
      {
        toolId: 'highlights-shadows',
        values: { highlights: -40, shadows: 60 },
        knobs: {
          shadows: { label: 'Dark areas', ends: ['Deeper', 'Lifted'] },
          highlights: { label: 'Sky', ends: ['Pulled back', 'Brighter'] },
        },
      },
    ],
  }),
  definePreset({
    id: 'golden-hour',
    name: 'Golden Hour',
    description:
      'Warmer light with richer, brighter oranges and yellows, like the hour before sunset.',
    icon: CloudSunIcon,
    steps: [
      {
        toolId: 'adjust-colors',
        values: { temperature: 35 },
        knobs: { temperature: { label: 'Warmth', ends: ['Cooler', 'Warmer'] } },
      },
      {
        toolId: 'hsl-color-mixer',
        values: {
          purpleHue: 70,
          magentaHue: 70,
          orangeSaturation: 50,
          yellowSaturation: 40,
          orangeLuminance: 20,
        },
      },
    ],
  }),
  definePreset({
    id: 'teal-and-orange',
    name: 'Teal & Orange',
    description:
      'Blues and purples turned toward teal and warm tones kept orange: the classic film grade.',
    icon: WavesIcon,
    steps: [
      {
        toolId: 'hsl-color-mixer',
        values: {
          blueHue: -100,
          purpleHue: -100,
          magentaHue: -60,
          redHue: 40,
          aquaSaturation: 30,
          orangeSaturation: 30,
        },
      },
      {
        toolId: 'adjust-colors',
        values: { contrast: 10 },
        knobs: {
          contrast: { label: 'Contrast', ends: ['Flatter', 'Punchier'] },
        },
      },
    ],
  }),
  definePreset({
    id: 'color-splash',
    name: 'Color Splash',
    description:
      'Every color turned gray except reds, oranges and yellows, so the warm parts stand out.',
    icon: PaintbrushIcon,
    steps: [
      {
        toolId: 'hsl-color-mixer',
        values: {
          greenSaturation: -100,
          aquaSaturation: -100,
          blueSaturation: -100,
          purpleSaturation: -100,
          magentaSaturation: -100,
        },
      },
    ],
  }),
  definePreset({
    id: 'matte-fade',
    name: 'Matte Fade',
    description:
      'Faded blacks, softer whites and cool shadows, like a matte film print.',
    icon: FilmIcon,
    steps: [
      {
        toolId: 'tone-curve',
        values: {
          curve: {
            // Black lifted to dark gray, a soft S, white just below white.
            rgb: [0, 0.12, 0.25, 0.27, 0.75, 0.79, 1, 0.95],
            red: [0, 0, 1, 1],
            green: [0, 0, 1, 1],
            // A little blue into the shadows only.
            blue: [0, 0.06, 0.5, 0.5, 1, 1],
          },
        },
      },
    ],
  }),
  definePreset({
    id: 'cross-process',
    name: 'Cross Process',
    description:
      'Punchy contrast, yellow-green highlights and blue-washed blacks, like slide film developed the wrong way.',
    icon: FlaskConicalIcon,
    steps: [
      {
        toolId: 'apply-lut',
        values: { lut: { name: 'Cross process', data: CROSS_PROCESS } },
      },
    ],
  }),
  // Masked adjustments: a change on part of the photo, as a photo editor's
  // gradient and radial filters do.
  definePreset({
    id: 'sky-pop',
    name: 'Sky Pop',
    description:
      'A darker, richer sky: the top of the photo gets less light and more color, fading out by the middle.',
    icon: MountainIcon,
    steps: [
      {
        toolId: 'layer:adjust',
        values: {
          exposure: -25,
          contrast: 10,
          saturation: 30,
          mask: 'linear',
          maskLine: { x1: 0.5, y1: 0, x2: 0.5, y2: 0.55 },
        },
        knobs: {
          exposure: { label: 'Sky light', ends: ['Darker', 'Brighter'] },
          saturation: { label: 'Sky color', ends: ['Muted', 'Richer'] },
        },
      },
    ],
  }),
  definePreset({
    id: 'spotlight',
    name: 'Spotlight',
    description:
      'Darkens everything outside a soft oval, so the middle of the photo stands out.',
    icon: SparkleIcon,
    steps: [
      {
        toolId: 'layer:adjust',
        values: {
          exposure: -45,
          mask: 'ellipse',
          maskArea: { x: 0.15, y: 0.1, width: 0.7, height: 0.8 },
          maskFeather: 25,
          maskInvert: true,
        },
        knobs: {
          exposure: { label: 'Edges', ends: ['Darker', 'Brighter'] },
          maskFeather: { label: 'Softness', ends: ['Sharp', 'Soft'] },
        },
      },
    ],
  }),
  definePreset({
    id: 'subject-pop',
    name: 'Subject Pop',
    description:
      'Finds the subject and dims and mutes everything behind it, so the person or product stands out.',
    icon: SparklesIcon,
    steps: [
      {
        toolId: 'layer:adjust',
        values: {
          exposure: -35,
          saturation: -60,
          mask: 'background',
          maskFeather: 1,
        },
        knobs: {
          exposure: { label: 'Background light', ends: ['Darker', 'Brighter'] },
          saturation: { label: 'Background color', ends: ['Gray', 'Colorful'] },
        },
      },
    ],
  }),
  // Text and graphics, made of ready-made layers: templates to type over.
  definePreset({
    id: 'cover-title',
    name: 'Cover Title',
    description:
      'The photo dimmed a little, with a big title in the middle. Type your own and drag it where you like.',
    icon: HeadingIcon,
    steps: onLayer('cover-title', {
      0: { opacity: { label: 'Darken', ends: ['None', 'Dark'] } },
      1: { text: { label: 'Title' }, placement: { label: 'Place' } },
    }),
  }),
  definePreset({
    id: 'sale-badge',
    name: 'Sale Badge',
    description:
      'A tilted round badge in the top-right corner that says SALE −30%. Change the text, the color or where it sits.',
    icon: BadgePercentIcon,
    steps: onLayer('sale-badge', {
      0: { fill: { label: 'Badge color' } },
      1: { text: { label: 'Badge text' } },
    }),
  }),
  definePreset({
    id: 'caption-bar',
    name: 'Caption Bar',
    description:
      'A see-through dark band along the bottom with a caption on it, readable on any photo.',
    icon: CaptionsIcon,
    steps: onLayer('caption-bar', {
      0: { opacity: { label: 'Band', ends: ['Clear', 'Solid'] } },
      1: { text: { label: 'Caption' } },
    }),
  }),
  definePreset({
    id: 'quote-card',
    name: 'Quote Card',
    description:
      'The photo darkened under a quote in serif type, ready to post. Type your own words.',
    icon: QuoteIcon,
    steps: onLayer('quote', {
      0: { opacity: { label: 'Darken', ends: ['None', 'Dark'] } },
      1: { text: { label: 'Quote' } },
    }),
  }),
  definePreset({
    id: 'lower-third',
    name: 'Lower Third',
    description:
      'A name and title on a dark strip at the bottom left, as on TV. Change the words and the accent color.',
    icon: TvMinimalIcon,
    steps: onLayer('lower-third', {
      1: { fill: { label: 'Accent' } },
      2: { text: { label: 'Name and title' } },
    }),
  }),
  definePreset({
    id: 'watermarked',
    name: 'Watermark',
    description:
      'Your name, small and see-through, in the bottom-right corner of every photo.',
    icon: CopyrightIcon,
    steps: onLayer('watermark', {
      0: {
        text: { label: 'Name' },
        opacity: { label: 'Visible', ends: ['Faint', 'Solid'] },
      },
    }),
  }),
  definePreset({
    id: 'shop-promo',
    name: 'Shop Promo',
    description:
      'Three layers for a product photo: a sale badge, a price tag and your shop on a band at the bottom. Drop in photos and each gets them.',
    icon: StoreIcon,
    steps: [
      ...onLayer('footer-band', { 1: { text: { label: 'Shop' } } }),
      ...onLayer('price-tag', { 0: { text: { label: 'Price' } } }),
      ...onLayer('sale-badge', { 1: { text: { label: 'Badge text' } } }),
    ],
  }),
  // Design: a canvas composed of shapes, Google Fonts and wrapped text.
  definePreset({
    id: 'event-poster',
    name: 'Event Poster',
    description:
      'An Instagram portrait poster: a big title, a short paragraph and the date on a star, over your photo.',
    icon: PartyPopperIcon,
    steps: [
      {
        toolId: 'social-media-size',
        values: { preset: 'instagram-portrait' },
      },
      ...onLayer('event-title', {
        1: { text: { label: 'Title' } },
        2: { text: { label: 'Details' } },
        4: { text: { label: 'Date' } },
      }),
    ],
  }),
  definePreset({
    id: 'thumbnail-callout',
    name: 'Thumbnail Callout',
    description:
      'A 1280×720 thumbnail with a speech bubble and an arrow pointing at what matters.',
    icon: MessageSquareIcon,
    steps: [
      { toolId: 'social-media-size', values: { preset: 'youtube-thumbnail' } },
      ...onLayer('callout', {
        1: { fill: { label: 'Bubble' } },
        2: { text: { label: 'Callout' } },
      }),
    ],
  }),
  definePreset({
    id: 'review-card',
    name: 'Review Card',
    description:
      'A square post with five stars and your rating on a dark band at the bottom.',
    icon: StarIcon,
    steps: [
      { toolId: 'social-media-size', values: { preset: 'instagram-square' } },
      ...onLayer('star-rating', { 6: { text: { label: 'Rating' } } }),
    ],
  }),
  definePreset({
    id: 'event-ticket',
    name: 'Event Ticket',
    description:
      'A square post with an amber ticket in the middle, its sides notched, and your event on it.',
    icon: TicketIcon,
    steps: [
      { toolId: 'social-media-size', values: { preset: 'instagram-square' } },
      ...onLayer('ticket', { 1: { text: { label: 'Ticket text' } } }),
    ],
  }),
  definePreset({
    id: 'sunset-banner',
    name: 'Sunset Banner',
    description:
      'A square post with a rounded banner in a sunset gradient of four colors and your title on it.',
    icon: RainbowIcon,
    steps: [
      { toolId: 'social-media-size', values: { preset: 'instagram-square' } },
      ...onLayer('gradient-banner', {
        0: { fillAngle: {} },
        1: { text: { label: 'Title' } },
      }),
    ],
  }),
  definePreset({
    id: 'business-card',
    name: 'Business Card, Front and Back',
    description:
      'A two-sided business card on one canvas: your photo with your name as the front, your details on a navy back. Saves a file per side, or a two-page PDF.',
    icon: ContactRoundIcon,
    steps: [
      {
        toolId: 'resize-image',
        values: { mode: 'exact', width: 1050, height: 600, fill: 'cover' },
      },
      {
        toolId: 'layer:canvas',
        values: { ...CARD_CANVAS, anchor: 'top-left', color: '#e2e8f0' },
      },
      { toolId: 'layer:board', board: 'Front side' },
      {
        toolId: 'layer:shape',
        board: 'Front side',
        values: {
          shape: 'rect',
          fill: '#0f172a',
          opacity: 80,
          placement: onCard(0, 430, 1050, 170),
        },
      },
      {
        toolId: 'layer:text',
        board: 'Front side',
        values: {
          text: 'ALEX KIM',
          font: 'g:Bebas Neue',
          weight: 400,
          color: '#ffffff',
          letterSpacing: 4,
          position: 'free',
          placement: onCard(60, 460, 520, 110),
        },
        knobs: { text: { label: 'Name' } },
      },
      { toolId: 'layer:board', board: 'Back side' },
      {
        toolId: 'layer:shape',
        board: 'Back side',
        values: {
          shape: 'rect',
          fill: '#0f172a',
          placement: onCard(1150, 0, 1050, 600),
        },
      },
      {
        toolId: 'layer:text',
        board: 'Back side',
        values: {
          text: 'hello@alexkim.com\n010-1234-5678',
          font: 'g:Inter',
          weight: 500,
          color: '#e2e8f0',
          lineHeight: 1.5,
          position: 'free',
          placement: onCard(1300, 200, 750, 200),
        },
        knobs: { text: { label: 'Details' } },
      },
      {
        toolId: 'layer:artboards',
        values: {
          boards: [
            { name: 'Front', x: 0, y: 0, width: 1050, height: 600 },
            { name: 'Back', x: 1150, y: 0, width: 1050, height: 600 },
          ],
        },
      },
    ],
  }),
  definePreset({
    id: 'sticker-title',
    name: 'Sticker Title',
    description:
      'A 1280×720 thumbnail with a big white word in a thick pink outline and a drop shadow, drawn by the layer’s style.',
    icon: StickerIcon,
    steps: [
      { toolId: 'social-media-size', values: { preset: 'youtube-thumbnail' } },
      ...onLayer('sticker-title', { 0: { text: { label: 'Sticker text' } } }),
    ],
  }),
];
