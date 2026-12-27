import { decimalText, statementSchema, type Statement } from './statement.ts';

export type StatementTextRow = { page: number; text: string; top?: number };
type Figure = 'date' | 'portfolio' | 'contributions' | 'units' | 'unitPrice' | 'costBasis' | 'reportedValue';

const labels: Record<Figure, string[]> = {
  date: ['statement closing date', 'statement end date', 'statement date', 'period ending', 'as of date', 'as of'],
  portfolio: ['plan portfolio', 'investment option', 'portfolio'],
  contributions: ['total contributions', 'statement contributions', 'contributions'],
  units: ['ending units held', 'ending units', 'units held', 'unit balance', 'shares held', 'units'],
  unitPrice: ['net asset value per unit', 'net asset value', 'price per unit', 'unit price', 'unit value', 'nav per unit', 'nav'],
  costBasis: ['known cost basis', 'total cost basis', 'adjusted cost basis', 'cost basis'],
  reportedValue: ['reported statement value', 'ending account value', 'ending account balance', 'ending market value',
    'statement value', 'account value', 'ending balance', 'market value'],
};

const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october',
  'november', 'december'];

function normalizeDate(value: string) {
  const numeric = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (numeric) return `${numeric[3]}-${numeric[1].padStart(2, '0')}-${numeric[2].padStart(2, '0')}`;
  const named = /^([a-z]+)\.? +(\d{1,2}),? +(\d{4})$/i.exec(value);
  if (!named) return value;
  const abbreviation = named[1].toLowerCase();
  const month = months.findIndex((name) => name === abbreviation || name.slice(0, 3) === abbreviation) + 1;
  return month ? `${named[3]}-${String(month).padStart(2, '0')}-${named[2].padStart(2, '0')}` : value;
}

const prefixes = Object.entries(labels).flatMap(([key, aliases]) =>
  aliases.map((alias) => ({ key: key as Figure, alias })))
  .sort((left, right) => right.alias.length - left.alias.length)
  .map(({ key, alias }) => ({ key, pattern: new RegExp(`^${alias}(?=[:=\\s]|$)\\s*[:=]?\\s*(.*)$`, 'i') }));

export function suggestStatementFigures(rows: StatementTextRow[]): Partial<Pick<Statement, Figure>> {
  const found = new Map<Figure, Set<string>>();
  for (const [index, row] of rows.entries()) {
    const text = row.text.trim().replace(/\s+/g, ' ');
    const match = prefixes.find(({ pattern }) => pattern.test(text));
    if (!match) continue;
    if (match.key === 'portfolio' && !/[:=]/.test(text)) continue;
    const [, inline] = match.pattern.exec(text)!;
    const next = rows[index + 1];
    const nearby = next?.page === row.page && (next.top === undefined || row.top === undefined || next.top - row.top <= 24);
    const value = inline || (match.key !== 'portfolio' && nearby ? next.text.trim() : '');
    if (!value) continue;
    const normalized = match.key === 'date' ? normalizeDate(value)
      : match.key === 'portfolio' ? value
        : decimalText(value, match.key !== 'units');
    if (!statementSchema.shape[match.key].safeParse(normalized).success) continue;
    const candidates = found.get(match.key) ?? new Set<string>();
    candidates.add(normalized);
    found.set(match.key, candidates);
  }
  return Object.fromEntries([...found].flatMap(([key, values]) => values.size === 1 ? [[key, [...values][0]]] : []));
}

export function readPastedStatementRows(text: string): StatementTextRow[] {
  return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => ({ page: 1, text: line }));
}
