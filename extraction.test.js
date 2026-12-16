const { test } = require('node:test');
const assert = require('node:assert/strict');
const { analyze } = require('./public/audit');

const cases = [
  ['I need a 5-page website for my bakery. Budget is ₹20,000. Delivery by 15 January 2027. No online payments. Contact form is required.', [
    ['audit-0', 'Confirmed', 'need a 5-page website for my bakery'],
    ['audit-1', 'Confirmed', 'website'],
    ['audit-2', 'Confirmed', '15 January 2027'],
    ['audit-3', 'Confirmed', 'Budget is ₹20,000'],
    ['audit-4', 'Out of scope', 'No online payments'],
    ['requirement-1', 'Confirmed', 'Contact form is required']
  ]],
  ['25 hazaar rupaye mera butjet hai.', [['audit-3', 'Confirmed']]],
  ['Our budget is 25 thousand ru.', [['audit-3', 'Confirmed']]],
  ['1.5 lakh ru tak budget hai.', [['audit-3', 'Confirmed']]],
  ['We can spend up to $2,000.', [['audit-3', 'Confirmed']]],
  ['Budget low hai.', [['audit-3', 'Unclear']]],
  ['A site with 25 pages.', [['audit-3', 'Missing']]],
  ['Delivery by 15/01/2027.', [['audit-2', 'Confirmed', '15/01/2027']]],
  ['Please deliver by next Friday.', [['audit-2', 'Confirmed', 'by next Friday']]],
  ['Website 10 din mein chahiye.', [['audit-2', 'Confirmed', '10 din mein']]],
  ['ASAP.', [['audit-2', 'Unclear']]],
  ['Delivery Monday. Delivery Friday.', [['audit-2', 'Unclear']]],
  ['Budget is ₹10,000. Budget is ₹20,000.', [['audit-3', 'Unclear']]],
  ['Cash chalega.', [['audit-4', 'Confirmed', 'Cash chalega']]],
  ['No UPI.', [['audit-4', 'Out of scope', 'No UPI']]],
  ['डाउनलोड सुविधा चाहिए।', [['requirement-1', 'Confirmed']]],
  ['Include CSV export and add search.', [['requirement-1', 'Confirmed', 'Include CSV export'], ['requirement-2', 'Confirmed', 'add search']]]
];

for (const [source, expected] of cases) {
  test(source, () => {
    const items = analyze(source);
    for (const [id, status, quote] of expected) {
      const item = items.find(entry => entry.id === id);
      assert.equal(item?.status, status);
      if (quote) assert.equal(item.quote, quote);
    }
    for (const item of items) {
      if (item.quote) assert.ok(source.includes(item.quote));
      for (const quote of item.quotes) assert.ok(source.includes(quote));
    }
  });
}

test('a budget range is one quoted decision', () => {
  const source = 'Budget is ₹20,000–₹30,000.';
  const item = analyze(source).find(field => field.id === 'audit-3');
  assert.equal(item.status, 'Confirmed');
  assert.deepEqual(item.quotes, ['Budget is ₹20,000–₹30,000']);
});

test('relative dates use the supplied local reference date', () => {
  const source = 'Delivery tomorrow.';
  const item = analyze(source, { referenceDate: '2026-12-31' })[2];
  assert.equal(item.quote, 'tomorrow');
  assert.equal(item.detail, 'tomorrow (2027-01-01)');
  assert.equal(analyze(source)[2].detail, 'tomorrow');
  assert.equal(analyze(source, { referenceDate: '2026-02-30' })[2].detail, 'tomorrow');
});
