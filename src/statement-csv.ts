import Papa from 'papaparse';
import { decimalText, statementSchema, type Statement } from './statement.ts';

export const maxStatementCsvBytes = 1024 * 1024;

export const statementColumns = [
  { key: 'date', label: 'Statement date', aliases: ['statement date', 'as of date', 'valuation date', 'date'] },
  { key: 'contributions', label: 'Contributions', aliases: ['contributions', 'total contributions', 'statement contributions'] },
  { key: 'units', label: 'Units held', aliases: ['units', 'units held', 'shares', 'shares held'] },
  { key: 'costBasis', label: 'Known cost basis', aliases: ['cost basis', 'known cost basis', 'total cost basis'] },
  { key: 'unitPrice', label: 'Unit price', aliases: ['unit price', 'unit value', 'price per unit', 'nav'] },
  { key: 'reportedValue', label: 'Reported statement value', aliases: ['statement value', 'market value', 'ending value', 'account value'] },
  { key: 'currency', label: 'Currency', aliases: ['currency', 'currency code'] },
] as const;

type StatementColumn = typeof statementColumns[number]['key'];
export type StatementColumnMapping = Partial<Record<StatementColumn, string>>;
type StatementCsv = { headers: string[]; rows: string[][] };
export type PlanDetails = Pick<Statement, 'plan' | 'portfolio' | 'nickname'>;

function headerKey(header: string) {
  return header.toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/usd$/, '');
}

export function parseStatementCsv(text: string): StatementCsv {
  const parsed = Papa.parse<string[]>(text, { delimitersToGuess: [',', '\t'], skipEmptyLines: 'greedy' });
  if (parsed.errors.length) throw new Error('This table could not be read. Include column headers and use commas or tabs between fields.');
  const [header, ...rows] = parsed.data;
  if (!header || !rows.length) throw new Error('Choose a CSV with column headers and at least one statement row.');
  const headers = header.map((column) => column.trim());
  if (headers.some((column) => !column) || new Set(headers.map((column) => column.toLowerCase())).size !== headers.length) {
    throw new Error('Give each CSV column a unique, non-empty header.');
  }
  const invalid = rows.findIndex((row) => row.length !== headers.length);
  if (invalid !== -1) throw new Error(`CSV record ${invalid + 2} has a different number of fields from the header.`);
  return { headers, rows };
}

export function suggestStatementColumns({ headers }: StatementCsv): StatementColumnMapping {
  return Object.fromEntries(statementColumns.flatMap(({ key, aliases }) => {
    const matching = headers.filter((header) => aliases.some((alias) => headerKey(alias) === headerKey(header)));
    return matching.length === 1 ? [[key, matching[0]]] : [];
  }));
}

function statementDate(value: string) {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  return us ? `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}` : value;
}

export function mapStatementCsv(
  csv: StatementCsv, mapping: StatementColumnMapping, details: PlanDetails,
  source: 'CSV statement' | 'Pasted statement table' = 'CSV statement',
): Statement[] {
  const selected = Object.values(mapping).filter(Boolean);
  if (!mapping.date) throw new Error('Map the statement date column.');
  if (new Set(selected).size !== selected.length || selected.some((column) => !csv.headers.includes(column))) {
    throw new Error('Assign each selected CSV column to one statement field.');
  }
  if (!details.plan.trim() || !details.portfolio.trim()) throw new Error('Enter a 529 plan and a plan portfolio.');
  const indexes = new Map(csv.headers.map((header, index) => [header, index]));
  const dates = new Set<string>();

  return csv.rows.map((row, index) => {
    const label = `CSV record ${index + 2}`;
    const read = (field: StatementColumn) => row[indexes.get(mapping[field] ?? '') ?? -1]?.trim() ?? '';
    const currency = read('currency').toUpperCase();
    if (currency && currency !== 'USD') throw new Error(`${label} has a currency other than USD.`);
    const reportedValue = decimalText(read('reportedValue'), true);
    const values = {
      units: decimalText(read('units')),
      unitPrice: decimalText(read('unitPrice'), true),
      costBasis: decimalText(read('costBasis'), true),
      contributions: decimalText(read('contributions'), true),
    };
    if (!reportedValue && Object.values(values).every((value) => !value)) {
      throw new Error(`${label} has no mapped statement figures. Check the column mapping.`);
    }
    const result = statementSchema.safeParse({
      ...details, ...values,
      date: statementDate(read('date')),
      source,
      ...(reportedValue ? { reportedValue } : {}),
    });
    if (!result.success) {
      const field = statementColumns.find(({ key }) => key === result.error.issues[0]?.path[0])?.label;
      throw new Error(`${label} has an invalid ${field?.toLowerCase() ?? 'statement field'}.`);
    }
    if (dates.has(result.data.date)) {
      throw new Error(`${label} repeats the statement date ${result.data.date}. Use one row per date for this portfolio.`);
    }
    dates.add(result.data.date);
    return result.data;
  });
}
