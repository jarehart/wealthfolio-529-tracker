import { z } from 'zod';

const units = z.string().regex(/^\d{1,13}(?:\.\d{1,8})?$/);
const money = z.string().regex(/^\d{1,15}(?:\.\d{1,2})?$/);

export const statementSchema = z.strictObject({
  date: z.iso.date(),
  nickname: z.string().trim().max(80),
  plan: z.string().trim().min(1).max(120),
  portfolio: z.string().trim().min(1).max(120),
  units: units.or(z.literal('')),
  unitPrice: units.or(z.literal('')),
  costBasis: money.or(z.literal('')),
  contributions: money.or(z.literal('')),
  source: z.string().trim().min(1).max(120),
  reportedValue: money.optional(),
});

export type Statement = z.infer<typeof statementSchema>;
export const statementHistory = z.array(statementSchema);

export function decimalText(value: string, dollars = false) {
  const text = dollars ? value.replace(/^\$\s*/, '') : value;
  return /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text) ? text.replaceAll(',', '') : text;
}

function scaled(value: string, digits: number) {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(digits, '0'));
}

const productPerCent = 10n ** 14n;

export function reconcileValue(statement: Statement) {
  const calculated = statement.units === '' || statement.unitPrice === '' ? null :
    (scaled(statement.units, 8) * scaled(statement.unitPrice, 8) + productPerCent / 2n) / productPerCent;
  const reported = statement.reportedValue === undefined ? null : scaled(statement.reportedValue, 2);
  return { calculated, reported, differs: calculated !== null && reported !== null && calculated !== reported };
}

export function statementValues(statement: Statement) {
  const { reported, calculated } = reconcileValue(statement);
  const value = reported ?? calculated;
  const cost = statement.costBasis === '' ? null : scaled(statement.costBasis, 2);
  const contributions = statement.contributions === '' ? null : scaled(statement.contributions, 2);
  return {
    value, cost, contributions,
    growth: value !== null && cost !== null ? value - cost : null,
  };
}

export function formatUsd(cents: bigint | null) {
  if (cents === null) return 'Unavailable';
  const absolute = cents < 0n ? -cents : cents;
  return `${cents < 0n ? '−' : ''}$${(absolute / 100n).toLocaleString('en-US')}.${String(absolute % 100n).padStart(2, '0')}`;
}

export function updateStatementHistory(existing: Statement[], incoming: Statement[]) {
  const byDate = new Map([...existing, ...incoming].map((statement) => [statement.date, statement]));
  return [...byDate.values()]
    .sort((left, right) => right.date.localeCompare(left.date));
}
