import type { ToolResult } from '@photo/director-mcp';
import { pictureSize } from '@photo/engine';

/** About how many characters of a tool's text make one token for the model. */
const CHARS_PER_TOKEN = 4;

/** About how many pixels of a picture make one token (Claude's rule of thumb). */
const PIXELS_PER_TOKEN = 750;

/** The longest side a model looks at a picture by; larger ones are scaled down. */
const LONGEST = 1568;

/** What a picture costs the model, by its size; none when it can't be read. */
function pictureTokens(base64: string): number {
  const size = pictureSize(
    Uint8Array.from(atob(base64.slice(0, 64 * 1024)), (char) =>
      char.charCodeAt(0),
    ),
  );
  if (!size) return 0;
  const scale = Math.min(1, LONGEST / Math.max(size.width, size.height));
  return Math.ceil(
    (size.width * scale * size.height * scale) / PIXELS_PER_TOKEN,
  );
}

/**
 * About what a tool's result gives the model to read (tokens), and the
 * pictures among it: its text and its pictures, by the usual rules of
 * thumb. A file handed back (an export) counts only when it is a picture.
 */
export function sentOf(result: ToolResult | null): {
  tokens: number;
  pictures: number;
} {
  let tokens = 0;
  let pictures = 0;
  for (const item of result?.content ?? []) {
    if (item.type === 'text') {
      tokens += Math.ceil(item.text.length / CHARS_PER_TOKEN);
    } else if (item.type === 'image') {
      tokens += pictureTokens(item.data);
      pictures += 1;
    } else if (item.resource.mimeType.startsWith('image/')) {
      tokens += pictureTokens(item.resource.blob);
      pictures += 1;
    }
  }
  return { tokens, pictures };
}

/** "about 12k tokens and 3 pictures" for what an agent was given to read. */
export function sentWords({
  tokens,
  pictures,
}: {
  tokens: number;
  pictures: number;
}): string {
  const amount =
    tokens < 1000
      ? `about ${tokens} tokens`
      : `about ${Math.round(tokens / 100) / 10}k tokens`;
  return pictures
    ? `${amount} and ${pictures} ${pictures === 1 ? 'picture' : 'pictures'}`
    : amount;
}
