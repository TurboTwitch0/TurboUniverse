import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate } from '../src/lib/calculator.ts';

test('Exact arithmetic handles operator aliases, Unicode signs and natural questions', () => {
  assert.equal(calculate('What is 12 times 8? Reply with only the number.'), '96');
  assert.equal(calculate('What’s 17 PLUS 4?'), '21');
  assert.equal(calculate('12x8'), '96');
  assert.equal(calculate(' −1.5 × .4 = '), '-0.6');
  assert.equal(calculate('Calculate -3 multiplied by -8.'), '24');
  assert.equal(calculate('Compute 9 minus -4'), '13');
  assert.equal(calculate('1 − 3'), '-2');
  assert.equal(calculate('+2.0 ÷ 0.25'), '8');
});

test('Decimal, large integer and repeating results are exact', () => {
  assert.equal(calculate('0.1 + 0.2'), '0.3');
  assert.equal(calculate('999999999999999 * 999999999999999'), '999999999999998000000000000001');
  assert.equal(calculate('0.000001 * 0.000001'), '0.000000000001');
  assert.equal(calculate('1/3'), '1/3');
  assert.equal(calculate('2 divided by -12'), '-1/6');
  assert.equal(calculate('0 / -3'), '0');
  assert.equal(calculate('1 ÷ -0.0000'), 'Division by zero is undefined.');
});

test('Only complete and unambiguous two-operand expressions use the calculator', () => {
  for (const prompt of [
    '', '1+-', 'x4', '1e9 + 1', '0x10', '2**9', '2 + 3 + 4', '1234567890123456 + 10',
    '0.1234567 * 2', 'What is 2 + 3? Explain your work.', '2 + 3 = 6?', 'How much is a dozen?',
    '5 + 3 kg', 'A box has 12 pens. How many in 8 boxes?', '2+3; throw Error()', ' '.repeat(200) + '1+1',
  ]) assert.equal(calculate(prompt), null, prompt);
});
