/** What a number said with a unit is in the field's own; null where it has none such. */
export type UnitOf = (value: number, unit: string) => number | null;

/** A number as people write it: "1,200" is twelve hundred, "1,5" one and a half. */
const numberOf = (text: string) =>
  Number(
    /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)
      ? text.replaceAll(',', '')
      : text.replace(',', '.'),
  );

const TOKEN = /\s*(?:(\d[\d,]*\.?\d*|\.\d+)\s*([a-z°″"%]+)?|([-+*/()]))/iy;

type Token = { value: number; share: boolean } | { sign: string };

function tokensOf(text: string, unitOf?: UnitOf): Token[] | null {
  const tokens: Token[] = [];
  TOKEN.lastIndex = 0;
  let end = 0;
  for (let found = TOKEN.exec(text); found; found = TOKEN.exec(text)) {
    end = TOKEN.lastIndex;
    const [, digits, unit, sign] = found;
    if (sign) {
      tokens.push({ sign });
      continue;
    }
    const value = numberOf(digits);
    if (!Number.isFinite(value)) return null;
    const said = unit ? (unitOf?.(value, unit.toLowerCase()) ?? null) : value;
    if (said !== null) tokens.push({ value: said, share: false });
    else if (unit === '%') tokens.push({ value: value / 100, share: true });
    else return null;
  }
  return end === text.length ? tokens : null;
}

/**
 * A number typed, or a sum: "120", "1200/2", "(40+8)*3", "2in + 5mm" where
 * the field knows units. One that begins with +, × or ÷ goes on from `now`,
 * what was there; "-20" is a number. A share is of `now` ("50%"), or of what
 * it is added to or taken from ("200 + 10%"). Null when it can't be read.
 */
export function counted(
  text: string,
  now: number,
  unitOf?: UnitOf,
): number | null {
  const said = text
    .trim()
    .replace(/[×xX](?=\s*[\d(.])/g, '*')
    .replaceAll('÷', '/')
    .replaceAll('−', '-');
  const tokens = said ? tokensOf(said, unitOf) : null;
  if (!tokens) return null;
  const first = tokens[0];
  if ('sign' in first && '+*/'.includes(first.sign)) {
    tokens.unshift({ value: now, share: false });
  }
  let at = 0;
  const sign = () => {
    const token = tokens[at];
    return token && 'sign' in token ? token.sign : null;
  };
  type Part = { value: number; share: boolean } | null;

  const one = (): Part => {
    const before = sign();
    if (before === '-' || before === '+') {
      at += 1;
      const part = one();
      return (
        part && { ...part, value: before === '-' ? -part.value : part.value }
      );
    }
    if (before === '(') {
      at += 1;
      const value = sum();
      if (value === null || sign() !== ')') return null;
      at += 1;
      return { value, share: false };
    }
    const token = tokens[at];
    if (!token || 'sign' in token) return null;
    at += 1;
    return token;
  };
  const product = (): Part => {
    let left = one();
    for (let how = sign(); left && (how === '*' || how === '/'); how = sign()) {
      at += 1;
      const right = one();
      left = right && {
        value:
          how === '*' ? left.value * right.value : left.value / right.value,
        share: false,
      };
    }
    return left;
  };
  const sum = (): number | null => {
    const start = product();
    if (!start) return null;
    let value = start.share ? start.value * now : start.value;
    for (let how = sign(); how === '+' || how === '-'; how = sign()) {
      at += 1;
      const part = product();
      if (!part) return null;
      const more = part.share ? value * part.value : part.value;
      value += how === '+' ? more : -more;
    }
    return value;
  };
  const made = sum();
  // Floats' noise off: 0.1 + 0.2 is 0.3.
  return made !== null && at === tokens.length && Number.isFinite(made)
    ? Number(made.toPrecision(12))
    : null;
}
