/** A number typed, or a small sum with the one that was there: "120", "+20", "*2", "120/3", "50%". Null when it is none. */
export function counted(text: string, now: number): number | null {
  const said = text.trim().replace(/×/g, '*').replace(/÷/g, '/');
  if (!said) return null;
  const share = /^(\d*\.?\d+)\s*%$/.exec(said);
  if (share) return (now * Number(share[1])) / 100;
  const number = Number(said);
  // "-20" is a number, not twenty less.
  if (Number.isFinite(number) && !said.startsWith('+')) return number;
  const sum = /^(-?\d*\.?\d+)?\s*([+\-*/])\s*(-?\d*\.?\d+)$/.exec(said);
  if (!sum) return null;
  const [, first, how, second] = sum;
  const a = first === undefined ? now : Number(first);
  const b = Number(second);
  const made = { '+': a + b, '-': a - b, '*': a * b, '/': a / b }[how];
  return made !== undefined && Number.isFinite(made) ? made : null;
}
