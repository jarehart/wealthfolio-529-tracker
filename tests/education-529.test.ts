import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { mapStatementCsv, parseStatementCsv, suggestStatementColumns } from '../src/statement-csv.ts';
import { formatUsd, reconcileValue, statementSchema, statementValues, updateStatementHistory } from '../src/statement.ts';
import { readPastedStatementRows, suggestStatementFigures } from '../src/statement-text.ts';

const statement = {
  date: '2025-11-01', nickname: '', plan: 'Synthetic state plan', portfolio: 'Synthetic target enrollment',
  units: '100', unitPrice: '25', costBasis: '2000', contributions: '1800', source: 'Synthetic plan statement',
};

test('uses the dated unit price and keeps known basis separate from contributions', () => {
  assert.deepEqual(statementValues(statementSchema.parse(statement)), {
    value: 250000n, cost: 200000n, contributions: 180000n, growth: 50000n,
  });
  assert.deepEqual(statementValues({ ...statement, unitPrice: '', contributions: '' }), {
    value: null, cost: 200000n, contributions: null, growth: null,
  });
  assert.equal(formatUsd(statementValues({ ...statement, unitPrice: '0' }).value), '$0.00');
  assert.equal(formatUsd(statementValues({ ...statement, units: '0.12345678', unitPrice: '1.01234567' }).value), '$0.12');
});

test('validates calendar dates and exact decimal inputs', () => {
  assert.equal(statementSchema.safeParse({ ...statement, date: '2025-02-30' }).success, false);
  assert.equal(statementSchema.safeParse({ ...statement, units: '1e3' }).success, false);
  assert.equal(statementSchema.safeParse({ ...statement, costBasis: '-1' }).success, false);
});

test('reuses a saved statement date for corrections and preserves other dates', () => {
  const previous = { ...statement, date: '2025-09-01' };
  const revised = { ...statement, unitPrice: '25.12' };
  assert.deepEqual(updateStatementHistory([statement, previous], [revised]), [revised, previous]);
});

const details = { plan: statement.plan, portfolio: statement.portfolio, nickname: '' };

test('maps synthetic statement rows and keeps contributions, units, and basis separate by date', async () => {
  const csv = parseStatementCsv(await readFile(new URL('../fixtures/education-529-statement.csv', import.meta.url), 'utf8'));
  const suggested = suggestStatementColumns(csv);
  assert.equal(suggested.date, 'As Of Date');
  assert.equal(suggested.costBasis, 'Cost Basis (USD)');
  assert.equal(suggested.contributions, undefined);
  const rows = mapStatementCsv(csv, { ...suggested, contributions: 'Contribution Total' }, details);
  assert.deepEqual(rows.map(({ date, contributions, units, costBasis }) => [date, contributions, units, costBasis]), [
    ['2025-11-01', '1800.00', '100', '2000.00'], ['2025-12-01', '2100.00', '112', '2300.00'],
  ]);
  assert.deepEqual(statementValues(rows[1]), { value: 280000n, cost: 230000n, contributions: 210000n, growth: 50000n });
  assert.deepEqual(reconcileValue(rows[1]), { reported: 280000n, calculated: 280000n, differs: false });
  assert.deepEqual(updateStatementHistory(rows, rows).map(({ date }) => date), ['2025-12-01', '2025-11-01']);
});

test('previews copied tables, preserves blanks, and exposes reconciliation differences', () => {
  const csv = parseStatementCsv('Date\tUnits\tUnit Price\tStatement Value\tCost Basis\n2025-12-02\t1,200\t1.001\t$1,201.21\t');
  const [row] = mapStatementCsv(csv, suggestStatementColumns(csv), details, 'Pasted statement table');
  assert.equal(row.source, 'Pasted statement table');
  assert.deepEqual(reconcileValue(row), { calculated: 120120n, reported: 120121n, differs: true });
  assert.deepEqual(statementValues(row), { value: 120121n, cost: null, contributions: null, growth: null });
});

test('rejects malformed, ambiguous or non-USD statement inputs before preview', () => {
  assert.throws(() => parseStatementCsv('Date,Units,units\n2025-12-01,1,2'), /unique/);
  assert.throws(() => parseStatementCsv('Date,Units,Cost Basis\n2025-12-01,10'), /number of fields/);
  const parse = (text: string) => {
    const csv = parseStatementCsv(text);
    return mapStatementCsv(csv, suggestStatementColumns(csv), details);
  };
  assert.throws(() => parse('Date,Units\n02/30/2025,1'), /invalid statement date/);
  assert.throws(() => parse('Date,Units\n2025-12-01,1e4'), /invalid units/);
  assert.throws(() => parse('Date,Units,Currency\n2025-12-01,1,EUR'), /other than USD/);
  assert.throws(() => parse('Date,Units\n2025-12-01,1\n2025-12-01,2'), /one row per date/);
  assert.throws(() => parse('Date,Units\n2025-12-01,'), /no mapped statement figures/);
  const csv = parseStatementCsv('Date,Units\n2025-12-01,1');
  assert.throws(() => mapStatementCsv(csv, { date: 'Date', units: 'Units', costBasis: 'Units' }, details), /one statement field/);
});

test('reads statement labels with their inline or neighboring values', () => {
  const rows = readPastedStatementRows([
    'Statement date: January 31, 2026',
    'Plan portfolio: Enrollment 2038',
    'Ending account value: $2,952.25',
    'Total contributions: $2,350.00',
    'Units held 120.500',
    'NAV:',
    '$24.50',
    'Known cost basis:',
    '$2,500.00',
  ].join('\n'));
  assert.deepEqual(suggestStatementFigures(rows), {
    date: '2026-01-31', portfolio: 'Enrollment 2038', reportedValue: '2952.25',
    contributions: '2350.00', units: '120.500', unitPrice: '24.50', costBasis: '2500.00',
  });
});

test('leaves unlabeled, conflicting, and different-page figures unassigned', () => {
  const rows = readPastedStatementRows([
    'Statement date: 02/01/2026',
    'Units held: 121',
    '24.50',
    'Ending balance: $2,964.50',
    'Ending balance: $5,900.00',
    'Total contributions: $2,380.25 and $3,001.50',
    'Known cost basis:',
  ].join('\n'));
  rows.push({ page: 2, text: '$2,500.00' });
  assert.deepEqual(suggestStatementFigures(rows), { date: '2026-02-01', units: '121' });
});
