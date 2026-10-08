import type { FormValues } from '@photo/engine';

/**
 * A text to add in one click, set up the way it is used: a big title, a
 * quiet subtitle, a dated line. It goes on the photo as one text layer
 * (`layer:text`) with these values, placed by hand in the middle; everything
 * stays editable. The words are the layer's own (English, like "Your text").
 */
export type TextPreset = {
  id: string;
  name: string;
  /** The text layer's values. */
  values: FormValues;
};

/** A box in the middle of the photo, `width` × `height` of it (0–1). */
const middle = (width: number, height: number, y = 0.5 - height / 2) => ({
  x: (1 - width) / 2,
  y,
  width,
  height,
  rotation: 0,
});

/** Today as a poster says it, e.g. "Fri 24 Oct". */
const posterDate = () =>
  new Date().toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

export const textPresets: readonly TextPreset[] = [
  {
    id: 'big-title',
    name: 'Big title',
    values: {
      text: 'Title',
      font: 'g:Bricolage Grotesque',
      weight: 700,
      letterSpacing: -3,
      position: 'free',
      placement: middle(0.7, 0.2),
    },
  },
  {
    id: 'subtitle',
    name: 'Subtitle',
    values: {
      text: 'Subtitle',
      font: 'g:Geist',
      weight: 400,
      position: 'free',
      placement: middle(0.5, 0.09),
    },
  },
  {
    id: 'body',
    name: 'Body',
    values: {
      text: 'A line of text',
      font: 'g:Geist',
      weight: 400,
      size: 4,
      position: 'free',
      fit: 'wrap',
      align: 'center',
      placement: middle(0.7, 0.12),
    },
  },
  {
    id: 'quote',
    name: 'Quote',
    values: {
      text: '“Quote”',
      font: 'g:DM Serif Display',
      weight: 400,
      position: 'free',
      placement: middle(0.56, 0.14),
    },
  },
  {
    id: 'label',
    name: 'Label',
    values: {
      text: 'Label',
      font: 'g:Geist Mono',
      weight: 400,
      uppercase: true,
      letterSpacing: 14,
      position: 'free',
      placement: middle(0.32, 0.05),
    },
  },
  {
    id: 'date',
    name: 'Date',
    values: {
      text: posterDate(),
      font: 'g:Geist Mono',
      weight: 400,
      position: 'free',
      placement: middle(0.4, 0.06),
    },
  },
  {
    id: 'handwritten',
    name: 'Handwritten',
    values: {
      text: 'hello',
      font: 'g:Caveat',
      weight: 700,
      position: 'free',
      placement: middle(0.4, 0.16),
    },
  },
  {
    id: 'outline-title',
    name: 'Outline title',
    values: {
      text: 'Bold',
      font: 'g:Bricolage Grotesque',
      weight: 700,
      color: '#ffffff',
      outline: '#17131f',
      outlineWidth: 14,
      position: 'free',
      placement: middle(0.6, 0.2),
    },
  },
];
