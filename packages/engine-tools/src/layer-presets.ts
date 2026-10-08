import type { FormValues, PresetStep, ToolDefinition } from '@photo/engine';
import {
  BadgePercentIcon,
  CalendarIcon,
  CaptionsIcon,
  CopyrightIcon,
  FrameIcon,
  HeadingIcon,
  MessageSquareIcon,
  PanelBottomIcon,
  PartyPopperIcon,
  QuoteIcon,
  RainbowIcon,
  SparkleIcon,
  StarIcon,
  StickerIcon,
  TagIcon,
  TicketIcon,
  TvMinimalIcon,
  TypeIcon,
} from 'lucide-react';

import { todayStamp } from './labels';

/**
 * A ready-made layer, as Photoshop's layer styles and templates: a board
 * already holding text, shapes and fills set up together. It goes on the
 * photo as one layer, and everything on it stays editable.
 */
export type LayerPreset = {
  id: string;
  name: string;
  /** One sentence: what it looks like. */
  description: string;
  icon: ToolDefinition['icon'];
  /**
   * The layer's own values, when not its defaults: its opacity, blend,
   * mask and style (shadows, glows, stroke, color overlay).
   */
  values?: FormValues;
  /** What is on the layer, bottom first. */
  items: PresetStep[];
};

const box = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  width,
  height,
  rotation: 0,
});

export const layerPresets: readonly LayerPreset[] = [
  {
    id: 'sale-badge',
    name: 'Sale badge',
    description: 'A tilted red circle in the top-right corner: SALE −30%.',
    icon: BadgePercentIcon,
    items: [
      {
        toolId: 'layer:shape',
        values: {
          shape: 'ellipse',
          fill: '#e11d48',
          placement: { ...box(0.66, 0.08, 0.26, 0.3467), rotation: -12 },
        },
      },
      {
        toolId: 'layer:text',
        values: {
          text: 'SALE\n−30%',
          weight: 900,
          position: 'free',
          placement: { ...box(0.69, 0.138, 0.2, 0.23), rotation: -12 },
        },
      },
    ],
  },
  {
    id: 'caption-bar',
    name: 'Caption bar',
    description: 'A see-through dark band along the bottom with a caption.',
    icon: CaptionsIcon,
    items: [
      {
        toolId: 'layer:shape',
        values: {
          fill: '#000000',
          opacity: 60,
          placement: box(0, 0.8, 1, 0.2),
        },
      },
      {
        toolId: 'layer:text',
        values: {
          text: 'Sunset at the lake',
          position: 'free',
          placement: box(0.08, 0.84, 0.84, 0.12),
        },
      },
    ],
  },
  {
    id: 'cover-title',
    name: 'Cover title',
    description:
      'The photo dimmed a little, with a big serif title in the middle.',
    icon: HeadingIcon,
    items: [
      { toolId: 'layer:fill', values: { color: '#000000', opacity: 35 } },
      {
        toolId: 'layer:text',
        values: {
          text: 'Summer Trip',
          font: 'serif',
          position: 'free',
          placement: box(0.1, 0.38, 0.8, 0.2),
          shadow: true,
        },
      },
    ],
  },
  {
    id: 'title-subtitle',
    name: 'Title and subtitle',
    description: 'A bold title at the top with a quieter line under it.',
    icon: TypeIcon,
    items: [
      {
        toolId: 'layer:text',
        values: {
          text: 'BIG NEWS',
          weight: 900,
          position: 'free',
          placement: box(0.1, 0.07, 0.8, 0.14),
          shadow: true,
        },
      },
      {
        toolId: 'layer:text',
        values: {
          text: 'Something worth telling people about',
          weight: 400,
          position: 'free',
          placement: box(0.18, 0.22, 0.64, 0.06),
          shadow: true,
        },
      },
    ],
  },
  {
    id: 'lower-third',
    name: 'Lower third',
    description:
      'A name and title on a dark strip at the bottom left, as on TV.',
    icon: TvMinimalIcon,
    items: [
      {
        toolId: 'layer:shape',
        values: {
          fill: '#000000',
          opacity: 70,
          placement: box(0, 0.76, 0.62, 0.15),
        },
      },
      {
        toolId: 'layer:shape',
        values: { fill: '#e11d48', placement: box(0, 0.76, 0.012, 0.15) },
      },
      {
        toolId: 'layer:text',
        values: {
          text: 'Alex Kim · Photographer',
          position: 'free',
          placement: box(0.035, 0.79, 0.55, 0.09),
        },
      },
    ],
  },
  {
    id: 'quote',
    name: 'Quote',
    description:
      'The photo darkened, with a quote in serif type in the middle.',
    icon: QuoteIcon,
    items: [
      { toolId: 'layer:fill', values: { color: '#000000', opacity: 45 } },
      {
        toolId: 'layer:text',
        values: {
          text: '“Make it simple,\nbut significant.”',
          font: 'serif',
          weight: 400,
          position: 'free',
          placement: box(0.12, 0.34, 0.76, 0.3),
        },
      },
    ],
  },
  {
    id: 'price-tag',
    name: 'Price tag',
    description: 'A price on a dark tag in the top-left corner.',
    icon: TagIcon,
    items: [
      {
        toolId: 'layer:text',
        values: {
          text: '$29',
          weight: 900,
          size: 7,
          background: '#111827',
          position: 'top-left',
          margin: 5,
        },
      },
    ],
  },
  {
    id: 'new-label',
    name: 'New label',
    description: 'NEW on a red label in the top-right corner.',
    icon: SparkleIcon,
    items: [
      {
        toolId: 'layer:text',
        values: {
          text: 'NEW',
          weight: 900,
          size: 5,
          background: '#e11d48',
          position: 'top-right',
          margin: 5,
        },
      },
    ],
  },
  {
    id: 'footer-band',
    name: 'Footer band',
    description: 'A solid band at the bottom with a line of small text.',
    icon: PanelBottomIcon,
    items: [
      {
        toolId: 'layer:shape',
        values: { fill: '#111827', placement: box(0, 0.9, 1, 0.1) },
      },
      {
        toolId: 'layer:text',
        values: {
          text: 'yourshop.com',
          weight: 400,
          position: 'free',
          placement: box(0.2, 0.925, 0.6, 0.05),
        },
      },
    ],
  },
  {
    id: 'watermark',
    name: 'Watermark',
    description:
      'Your name, small and see-through, in the bottom-right corner.',
    icon: CopyrightIcon,
    items: [
      {
        toolId: 'layer:text',
        values: {
          text: '© Your name',
          weight: 400,
          size: 3.5,
          opacity: 70,
          position: 'bottom-right',
          margin: 3,
        },
      },
    ],
  },
  {
    id: 'date-stamp',
    name: 'Date stamp',
    description: 'An orange film-camera date in the bottom-right corner.',
    icon: CalendarIcon,
    items: [
      {
        toolId: 'layer:text',
        values: {
          text: todayStamp(),
          font: 'mono',
          weight: 400,
          size: 5,
          color: '#ff9a3c',
          position: 'bottom-right',
          margin: 4,
        },
      },
    ],
  },
  {
    id: 'thin-frame',
    name: 'Thin frame',
    description: 'A thin white line inset from the edges.',
    icon: FrameIcon,
    items: [
      {
        toolId: 'layer:shape',
        values: {
          fill: 'transparent',
          stroke: '#ffffff',
          strokeWidth: 1,
          placement: box(0.04, 0.04, 0.92, 0.92),
        },
      },
    ],
  },
  // Design: the shapes, Google Fonts and wrapped text a blank canvas uses.
  {
    id: 'event-title',
    name: 'Event poster',
    description:
      'A big title in Bebas Neue, a short paragraph and the date on a star.',
    icon: PartyPopperIcon,
    items: [
      { toolId: 'layer:fill', values: { color: '#000000', opacity: 40 } },
      {
        toolId: 'layer:text',
        values: {
          text: 'SUMMER\nFEST',
          font: 'g:Bebas Neue',
          weight: 400,
          color: '#fde047',
          align: 'left',
          lineHeight: 0.9,
          position: 'free',
          placement: box(0.08, 0.08, 0.7, 0.34),
        },
      },
      {
        toolId: 'layer:text',
        values: {
          text: 'Live music, food and friends by the river. Bring a blanket and stay for the fireworks.',
          font: 'g:Montserrat',
          weight: 400,
          size: 3.6,
          lineHeight: 1.4,
          color: '#ffffff',
          align: 'left',
          position: 'free',
          fit: 'wrap',
          placement: box(0.08, 0.48, 0.55, 0.3),
        },
      },
      {
        toolId: 'layer:shape',
        values: {
          shape: 'star',
          points: 12,
          depth: 22,
          fill: '#f97316',
          placement: { ...box(0.64, 0.6, 0.3, 0.3), rotation: -8 },
        },
      },
      {
        toolId: 'layer:text',
        values: {
          text: 'AUG\n24',
          font: 'g:Bebas Neue',
          weight: 400,
          color: '#ffffff',
          lineHeight: 0.9,
          position: 'free',
          placement: { ...box(0.7, 0.67, 0.18, 0.16), rotation: -8 },
        },
      },
    ],
  },
  {
    id: 'callout',
    name: 'Callout',
    description: 'A speech bubble that says Look at this! with an arrow.',
    icon: MessageSquareIcon,
    items: [
      {
        toolId: 'layer:shape',
        values: {
          shape: 'arrow',
          fill: '#facc15',
          stroke: '#111111',
          strokeWidth: 0.5,
          placement: { ...box(0.06, 0.66, 0.3, 0.12), rotation: -25 },
        },
      },
      {
        toolId: 'layer:shape',
        values: {
          shape: 'bubble',
          radius: 30,
          fill: '#ffffff',
          stroke: '#111111',
          strokeWidth: 0.6,
          placement: box(0.34, 0.42, 0.42, 0.26),
        },
      },
      {
        toolId: 'layer:text',
        values: {
          text: 'Look at this!',
          font: 'g:Bangers',
          weight: 400,
          color: '#111111',
          letterSpacing: 4,
          position: 'free',
          placement: box(0.38, 0.45, 0.34, 0.13),
        },
      },
    ],
  },
  {
    id: 'star-rating',
    name: 'Star rating',
    description:
      'Five stars and a rating on a dark rounded band at the bottom.',
    icon: StarIcon,
    items: [
      {
        toolId: 'layer:shape',
        values: {
          shape: 'rect',
          fill: '#000000',
          opacity: 55,
          radius: 40,
          placement: box(0.05, 0.8, 0.9, 0.13),
        },
      },
      {
        toolId: 'layer:shape',
        values: {
          shape: 'star',
          points: 5,
          depth: 55,
          fill: '#f59e0b',
          placement: box(0.08, 0.835, 0.065, 0.065),
        },
      },
      {
        toolId: 'layer:shape',
        values: {
          shape: 'star',
          points: 5,
          depth: 55,
          fill: '#f59e0b',
          placement: box(0.155, 0.835, 0.065, 0.065),
        },
      },
      {
        toolId: 'layer:shape',
        values: {
          shape: 'star',
          points: 5,
          depth: 55,
          fill: '#f59e0b',
          placement: box(0.23, 0.835, 0.065, 0.065),
        },
      },
      {
        toolId: 'layer:shape',
        values: {
          shape: 'star',
          points: 5,
          depth: 55,
          fill: '#f59e0b',
          placement: box(0.305, 0.835, 0.065, 0.065),
        },
      },
      {
        toolId: 'layer:shape',
        values: {
          shape: 'star',
          points: 5,
          depth: 55,
          fill: '#f59e0b',
          placement: box(0.38, 0.835, 0.065, 0.065),
        },
      },
      {
        toolId: 'layer:text',
        values: {
          text: '4.9 · 2,000 reviews',
          font: 'g:Inter',
          weight: 700,
          color: '#ffffff',
          align: 'left',
          position: 'free',
          placement: box(0.48, 0.84, 0.42, 0.06),
        },
      },
    ],
  },
  {
    id: 'ticket',
    name: 'Ticket',
    description:
      'An amber ticket with round notches cut from its sides: ADMIT ONE.',
    icon: TicketIcon,
    items: [
      {
        // A rectangle with two circles subtracted (Combine shapes), as a path.
        toolId: 'layer:path',
        values: {
          path: [
            {
              closed: true,
              points: [
                { x: 0, y: 0 },
                { x: 1, y: 0 },
                { x: 1, y: 0.37143, out: { x: 0.96686, y: 0.37143 } },
                {
                  x: 0.94,
                  y: 0.5,
                  in: { x: 0.94, y: 0.42899 },
                  out: { x: 0.94, y: 0.57101 },
                },
                { x: 1, y: 0.62857, in: { x: 0.96686, y: 0.62857 } },
                { x: 1, y: 1 },
                { x: 0, y: 1 },
                { x: 0, y: 0.62857, out: { x: 0.03314, y: 0.62857 } },
                {
                  x: 0.06,
                  y: 0.5,
                  in: { x: 0.06, y: 0.57101 },
                  out: { x: 0.06, y: 0.42899 },
                },
                { x: 0, y: 0.37143, in: { x: 0.03314, y: 0.37143 } },
              ],
            },
          ],
          fill: '#f59e0b',
          placement: box(0.3, 0.375, 0.4, 0.25),
        },
      },
      {
        toolId: 'layer:text',
        values: {
          text: 'ADMIT ONE',
          font: 'g:Bebas Neue',
          weight: 400,
          color: '#1f2937',
          position: 'free',
          placement: box(0.37, 0.44, 0.26, 0.12),
        },
      },
    ],
  },
  {
    id: 'gradient-banner',
    name: 'Gradient banner',
    description:
      'A rounded banner in a four-color sunset gradient with a bold white title.',
    icon: RainbowIcon,
    items: [
      {
        toolId: 'layer:shape',
        values: {
          shape: 'rect',
          radius: 18,
          fillStyle: 'gradient',
          // Purple through pink and orange to gold, left to right.
          fill: '#4c1d95',
          fillStops: [
            { at: 35, color: '#db2777' },
            { at: 70, color: '#f97316' },
          ],
          fillEnd: '#facc15',
          fillAngle: 0,
          placement: box(0.1, 0.38, 0.8, 0.24),
        },
      },
      {
        toolId: 'layer:text',
        values: {
          text: 'GOLDEN HOUR',
          font: 'g:Bebas Neue',
          weight: 400,
          color: '#ffffff',
          letterSpacing: 6,
          position: 'free',
          placement: box(0.16, 0.42, 0.68, 0.16),
        },
      },
    ],
  },
  {
    id: 'sticker-title',
    name: 'Sticker title',
    description:
      'A big white word with a thick pink outline and a drop shadow, like a sticker: the layer’s style.',
    icon: StickerIcon,
    // The outline and the shadow are the layer's style, so whatever is put
    // on the layer gets them too.
    values: {
      styleStroke: true,
      styleStrokeColor: '#db2777',
      styleStrokeWidth: 1.4,
      styleShadow: true,
      styleShadowOpacity: 45,
      styleShadowDistance: 1.4,
      styleShadowSize: 1,
    },
    items: [
      {
        toolId: 'layer:text',
        values: {
          text: 'WOW!',
          font: 'g:Bangers',
          weight: 400,
          color: '#ffffff',
          letterSpacing: 4,
          position: 'free',
          placement: { ...box(0.18, 0.36, 0.64, 0.24), rotation: -6 },
        },
      },
    ],
  },
];

export const getLayerPreset = (id: string) =>
  layerPresets.find((preset) => preset.id === id);
