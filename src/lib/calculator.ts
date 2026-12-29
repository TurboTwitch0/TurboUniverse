/** Match only a complete two-operand calculation. Never evaluate user input as code. */
const operand = '([+-]?(?:\\d{1,15}(?:\\.\\d{1,6})?|\\.\\d{1,6}))';
const operator = '([+*/÷×x-]|plus|minus|times|multiplied by|divided by)';
const expression = new RegExp('^' + operand + ' *' + operator + ' *' + operand + '$');

function fraction(value: string) {
  const [whole, decimals = ''] = value.split('.');
  return { n: BigInt(whole + decimals), d: 10n ** BigInt(decimals.length) };
}

/** Show short decimals exactly and longer or repeating results as reduced fractions. */
function display(n: bigint, d: bigint) {
  if (d === 0n) return 'Division by zero is undefined.';
  if (n === 0n) return '0';
  const sign = (n < 0n) !== (d < 0n) ? '-' : '';
  if (n < 0n) n = -n;
  if (d < 0n) d = -d;
  let digits = sign + (n / d);
  let remainder = n % d;
  if (!remainder) return digits;
  digits += '.';
  for (let i = 0; i < 12; i++) {
    remainder *= 10n;
    digits += remainder / d;
    remainder %= d;
    if (!remainder) return digits;
  }
  let a = n, b = d;
  while (b) [a, b] = [b, a % b];
  return sign + (n / a) + '/' + (d / a);
}

export function calculate(text: string): string | null {
  if (text.length > 160) return null;
  const normalized = text.trim().toLowerCase().replace(/\s+/g, ' ').replace(/−/g, '-')
    .replace(/^(?:what is|what['’]s|calculate|compute) /, '')
    .replace(/[?.] (?:reply|answer) with (?:only |just )?(?:the )?(?:number|result|answer)(?: only)?\.?$/, '')
    .replace(/[?=.]$/, '').trim();
  if (/^[+-]?0x\d/.test(normalized)) return null;
  const match = expression.exec(normalized);
  if (!match) return null;
  const left = fraction(match[1]), right = fraction(match[3]);
  switch (match[2]) {
    case '+': case 'plus': return display(left.n * right.d + right.n * left.d, left.d * right.d);
    case '-': case 'minus': return display(left.n * right.d - right.n * left.d, left.d * right.d);
    case '*': case '×': case 'x': case 'times': case 'multiplied by': return display(left.n * right.n, left.d * right.d);
    case '/': case '÷': case 'divided by': return display(left.n * right.d, left.d * right.n);
    default: return null;
  }
}
