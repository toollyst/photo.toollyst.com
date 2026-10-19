/** "Claude Desktop" → "Claude": the AI, as its sentences call it. */
export const shortName = (name: string) =>
  name.replace(/\s+(Desktop|Code)$/i, '') || name;

/** "1 change", "4 changes". */
export const changesText = (count: number) =>
  count === 1 ? '1 change' : `${count} changes`;
