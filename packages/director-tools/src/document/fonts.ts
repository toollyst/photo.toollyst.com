// The fonts installed on the device, as Photoshop's and Illustrator's font
// menus list them. Text set in one keeps only its name (set_values with the
// `font` given here); a device without it draws a stand-in.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import { installedFontValue } from '@photo/doc';
import { z } from 'zod';

import type { InstalledFonts } from './deps';

/** At most this many in one answer: a device can have thousands. */
const MOST = 40;

export function fontTools(deps: InstalledFonts): Tool[] {
  return [
    tool({
      name: 'installed_fonts',
      title: 'Installed fonts',
      description:
        'Lists fonts installed on this device whose names have every word of `query`. Put one on text with set_values {font: its "font"}; only its name is kept. The device may ask the person first.',
      scope: 'read',
      readOnly: true,
      input: z
        .object({
          query: z
            .string()
            .nullable()
            .describe('Words of the name, e.g. "avenir bold"; null for all.'),
        })
        .describe('Which.'),
      run: async ({ query }) => {
        const words = (query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
        const found = (await deps.installedFonts()).filter((font) => {
          const name =
            `${font.fullName} ${font.name} ${font.family}`.toLowerCase();
          return words.every((word) => name.includes(word));
        });
        return jsonResult({
          fonts: found.slice(0, MOST).map((font) => ({
            font: installedFontValue(font.name),
            name: font.fullName,
            family: font.family,
            style: font.style,
          })),
          ...(found.length > MOST ? { more: found.length - MOST } : {}),
        });
      },
    }),
  ];
}
