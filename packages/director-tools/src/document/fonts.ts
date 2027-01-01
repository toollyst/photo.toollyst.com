// The fonts installed on the device, as Photoshop's and Illustrator's font
// menus list them. Text set in one keeps only its name (set_values with the
// `font` given here); a device without it draws a stand-in.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import { installedFontValue } from '@photo/doc';
import { variationsText } from '@photo/engine';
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
    tool({
      name: 'font_axes',
      title: 'Variable font axes',
      description:
        'A variable font’s axes (tag, name, min, default, max) and named instances, for a font file the photo holds ("a:…") or an installed font ("l:…"). Set them on text with set_values {variations: ""wght" 650, "wdth" 80"} or on letters with text_style; an instance’s axes as they are.',
      scope: 'read',
      readOnly: true,
      input: z
        .object({
          font: z
            .string()
            .describe('A text’s font value, e.g. "l:Avenir-Book" or "a:…".'),
          letters: z
            .string()
            .nullish()
            .describe(
              'Say instead which of these letters it lacks (any font).',
            ),
        })
        .describe('Which font.'),
      run: async ({ font, letters }) => {
        if (letters) {
          const has = await deps.fontLetters(font);
          if (!has)
            throw new Error(`The letters of ${font} can’t be read here.`);
          const all = new Set(has);
          return jsonResult({
            font,
            letters: has.length,
            lacks: [...new Set(letters)]
              .filter((letter) => !all.has(letter.codePointAt(0) ?? 0))
              .join(''),
          });
        }
        const found = await deps.fontAxes(font);
        if (!found) {
          throw new Error(
            'That font can’t be read here: give a font file the photo holds ("a:…") or an installed font ("l:…", installed_fonts). Google fonts ("g:…") don’t vary.',
          );
        }
        if (!found.axes.length) {
          return jsonResult({
            font,
            axes: [],
            note: 'This font doesn’t vary.',
          });
        }
        return jsonResult({
          font,
          axes: found.axes,
          instances: found.instances.map((instance) => ({
            name: instance.name,
            variations: variationsText(instance.axes),
          })),
        });
      },
    }),
  ];
}
