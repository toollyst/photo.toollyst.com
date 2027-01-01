// Find and Replace and Check Spelling through a photo's text, as
// Illustrator's Edit menu (and Photoshop's Find and Replace Text and
// Check Spelling) do them: every text layer that shows and is not
// locked, top first. Replacing is one edit, proposed or applied as any
// other; the dictionary and the words taught it are the device's.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import {
  changeCase,
  changeDigits,
  checkSpelling,
  DIGITS,
  fillWords,
  findText,
  fontsInText,
  installedFontValue,
  type PhotoDocument,
  replaceFont,
  replaceText,
  SAMPLE_WORDS,
  smartPunctuation,
  type TextPlace,
} from '@photo/doc';
import { SPELLING_LANGUAGES, type SpellingLanguage } from '@photo/engine';
import { z } from 'zod';

import type { Editing, InstalledFonts, TextChecking } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId, photoOf } from './target';

/** At most this many places in one answer. */
const MOST = 100;

/** A place with the text around it, so the word reads in its line. */
function shown(photo: PhotoDocument, place: TextPlace) {
  const step = photo.steps.find((each) => each.id === place.stepId);
  const letters = Array.from(String(step?.values.text ?? ''));
  const from = Math.max(0, place.start - 20);
  const to = Math.min(letters.length, place.end + 20);
  return {
    ...place,
    around: `${from > 0 ? '…' : ''}${letters.slice(from, to).join('')}${
      to < letters.length ? '…' : ''
    }`,
  };
}

const LANGUAGES = SPELLING_LANGUAGES.map((each) => each.value) as [
  SpellingLanguage,
  ...SpellingLanguage[],
];

const CASES = ['upper', 'lower', 'title', 'sentence'] as const;

export function findTextTools(
  deps: Editing & TextChecking & InstalledFonts,
): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'find_text',
      title: 'Find and replace, check spelling',
      description:
        'A photo’s text as a whole (Illustrator’s Find and Replace and Check Spelling): every text layer that shows and isn’t locked, top first, places as letter ranges (text_style’s). "find" lists where `find` is; "replace" puts `replace` there everywhere (or in `stepIds`), one edit; "spelling" lists words not in the dictionary and words said twice, each with suggestions (replace one with text_style "edit"); "learn" and "forget" teach the device’s dictionary `words` (Propose or Auto, done at once). The Type menu: "case" changes the letters to `to` (Change Case), "punctuation" curls quotes and makes dashes, ellipses, fractions and one space after a full stop (Smart Punctuation), "digits" writes its digits as `to` does, "fill" puts sample words in a text (all its box holds), "fonts" lists the fonts the text is set in (`missing`: not on this device), "replace_font" sets text in font `find` in font `replace` (Find Font); all in `stepIds` when given.',
      scope: 'read',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        action: z.enum([
          'find',
          'replace',
          'spelling',
          'learn',
          'forget',
          'case',
          'punctuation',
          'fonts',
          'replace_font',
          'digits',
          'fill',
        ]),
        find: z.string().nullable().describe('What to find.'),
        replace: z.string().nullable().describe('What it becomes.'),
        matchCase: z.boolean().nullable().describe('Case counts (false).'),
        wholeWord: z
          .boolean()
          .nullable()
          .describe('Only as a word of its own (false).'),
        stepIds: z
          .array(z.string())
          .nullable()
          .describe('Replace only in these text layers.'),
        language: z
          .enum(LANGUAGES)
          .nullable()
          .describe(
            'The dictionary words in Latin letters are looked up in: "en-us" when null. Korean, Cyrillic and Greek words go to their own.',
          ),
        words: z.array(z.string()).nullable(),
        to: z
          .enum([
            'upper',
            'lower',
            'title',
            'sentence',
            'latin',
            'arabic',
            'persian',
            'devanagari',
            'korean',
          ])
          .nullable()
          .describe(
            'case: the case. digits: whose (latin, arabic ١, persian ۱, devanagari १). fill: sample words, latin or korean.',
          ),
      }),
      run: async (
        {
          photoId,
          action,
          find,
          replace,
          matchCase,
          wholeWord,
          stepIds,
          language,
          words,
          to,
        },
        context,
      ) => {
        const options = {
          matchCase: matchCase === true,
          wholeWord: wholeWord === true,
        };
        if (action === 'learn' || action === 'forget') {
          if (!context.caller.scopes.includes('propose')) {
            throw new Error(
              `Not allowed: ${action} needs permission to propose changes (Propose or Auto), which this connection does not have.`,
            );
          }
          if (!words?.length) throw new Error(`${action} takes \`words\`.`);
          for (const word of words) {
            if (action === 'learn') deps.learnWord(word);
            else deps.forgetWord(word);
          }
          return jsonResult({ learned: deps.learnedWords().length });
        }
        const { photo } = photoOf(deps, context, photoId);
        if (action === 'spelling') {
          const found = await checkSpelling(photo.document, deps.speller, {
            language: language ?? 'en-us',
            learned: deps.learnedWords(),
          });
          return jsonResult({
            photoId: photo.id,
            misspelled: found
              .slice(0, MOST)
              .map((each) => ({ ...shown(photo.document, each), ...each })),
            ...(found.length > MOST ? { more: found.length - MOST } : {}),
          });
        }
        const some = stepIds ?? undefined;
        if (action === 'fonts') {
          const here = (await deps.installedFonts()).map(({ name }) =>
            installedFontValue(name),
          );
          return jsonResult({
            photoId: photo.id,
            fonts: fontsInText(photo.document).map((used) => ({
              ...used,
              // Installed where the text was made, and not on this device.
              ...(used.font.startsWith('l:') &&
              here.length &&
              !here.includes(used.font)
                ? { missing: true }
                : {}),
            })),
          });
        }
        if (action === 'digits') {
          const whose = DIGITS.find((each) => each === to);
          if (!whose) throw new Error(`digits takes \`to\`: ${DIGITS}.`);
          return edit(
            context,
            photo.id,
            (now) => changeDigits(now, whose, some),
            (_after, made) => ({ layers: made.result as number }),
            { unchanged: 'No digit in the text would change.' },
          );
        }
        if (action === 'fill') {
          const [stepId] = stepIds ?? [];
          const said = SAMPLE_WORDS.find((each) => each === to);
          if (!stepId || !said) {
            throw new Error(
              'fill takes one of `stepIds` and `to`: latin or korean.',
            );
          }
          return edit(
            context,
            photo.id,
            (now) =>
              fillWords(
                now,
                stepId,
                { start: 0, end: Number.MAX_SAFE_INTEGER },
                said,
                photo.frame,
              ),
            (_after, made) => ({
              letters: (made.result as { end: number }).end,
            }),
            { unchanged: `${stepId} is no text layer.` },
          );
        }
        if (action === 'case' || action === 'punctuation') {
          const cased = CASES.find((each) => each === to);
          if (action === 'case' && !cased) {
            throw new Error(`case takes \`to\`: ${CASES}.`);
          }
          return edit(
            context,
            photo.id,
            (now) =>
              cased
                ? changeCase(now, cased, some)
                : smartPunctuation(now, {}, some),
            (_after, made) => ({ layers: made.result as number }),
            { unchanged: 'Nothing in the text would change.' },
          );
        }
        if (!find) throw new Error(`${action} takes \`find\`.`);
        if (action === 'replace_font') {
          if (!replace) throw new Error('replace_font takes `replace`.');
          return edit(
            context,
            photo.id,
            (now) => replaceFont(now, find, replace, some),
            (_after, made) => ({ layers: made.result as number }),
            { unchanged: `No text is set in ${find}; fonts lists them.` },
          );
        }
        if (action === 'replace') {
          if (replace === null) throw new Error('replace takes `replace`.');
          return edit(
            context,
            photo.id,
            (now) =>
              replaceText(now, find, replace, {
                ...options,
                ...(stepIds ? { stepIds } : {}),
              }),
            (_after, made) => ({ replaced: made.result as number }),
            { unchanged: `"${find}" is not in the text.` },
          );
        }
        const found = findText(photo.document, find, options);
        return jsonResult({
          photoId: photo.id,
          found: found
            .slice(0, MOST)
            .map((each) => shown(photo.document, each)),
          ...(found.length > MOST ? { more: found.length - MOST } : {}),
        });
      },
    }),
  ];
}
