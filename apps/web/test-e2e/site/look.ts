import type { Locator } from '@playwright/test';

/** How a button looks at rest: its line, shadow, colour and cursor. */
export const lookOf = (button: Locator) =>
  button.evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      borderStyle: style.borderTopStyle,
      borderColor: style.borderTopColor,
      boxShadow: style.boxShadow,
      background: style.backgroundColor,
      cursor: style.cursor,
    };
  });
