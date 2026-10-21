import { defineLayer } from '../define';

export const ntsc = defineLayer({
  kind: 'ntsc',
  label: 'NTSC colors',
  description:
    'Photoshop’s NTSC Colors: holds colors to what an NTSC broadcast carries, toning down colors too strong for television so they don’t bleed.',
  role: 'pixel',
  props: {},
});
