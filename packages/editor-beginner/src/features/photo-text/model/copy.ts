import { msg } from '@photo/editor';
import { clipboard } from '@photo/editor/platform';
import type { WordLine } from '@photo/engine';

import { say } from '../../../shared/lib/say';

/** Puts what lines say on the clipboard, a line each. */
export async function copyLines(lines: readonly WordLine[]) {
  try {
    await clipboard().writeText(lines.map(({ text }) => text).join('\n'));
    say(msg('Text copied'));
  } catch {
    say(msg('The text couldn’t be copied'));
  }
}
