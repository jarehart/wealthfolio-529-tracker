import { useRef, useState, type ChangeEvent } from 'react';
import {
  mapStatementCsv, maxStatementCsvBytes, parseStatementCsv, statementColumns, suggestStatementColumns,
  type PlanDetails, type StatementColumnMapping,
} from './statement-csv.ts';
import type { Statement } from './statement.ts';

export function StatementImport({ defaults, busy, preview, invalidate }: {
  defaults?: PlanDetails;
  busy: boolean;
  preview: (statements: Statement[]) => void;
  invalidate: () => void;
}) {
  const [loaded, setLoaded] = useState<{
    table: ReturnType<typeof parseStatementCsv>;
    label: string;
    source: 'CSV statement' | 'Pasted statement table';
  } | null>(null);
  const [pasted, setPasted] = useState('');
  const [mapping, setMapping] = useState<StatementColumnMapping>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const planForm = useRef<HTMLFormElement>(null);

  function loadTable(text: string, label: string, source: NonNullable<typeof loaded>['source']) {
    if (new TextEncoder().encode(text).length > maxStatementCsvBytes) throw new Error('Choose a statement file or table no larger than 1 MiB.');
    const table = parseStatementCsv(text);
    setLoaded({ table, label, source });
    setMapping(suggestStatementColumns(table));
  }

  function startLoad() {
    setError('');
    setLoaded(null);
    invalidate();
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    startLoad();
    setLoading(true);
    try {
      if (file.size > maxStatementCsvBytes) throw new Error('Choose a CSV no larger than 1 MiB.');
      loadTable(await file.text(), file.name, 'CSV statement');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not open the statement CSV.');
    } finally {
      setLoading(false);
    }
  }

  function loadPasted() {
    startLoad();
    try {
      loadTable(pasted, 'Pasted statement table', 'Pasted statement table');
      setPasted('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not read the pasted statement table.');
    }
  }

  function previewMapping() {
    const form = planForm.current;
    if (!loaded || !form?.reportValidity()) return;
    const fields = new FormData(form);
    setError('');
    invalidate();
    try {
      preview(mapStatementCsv(loaded.table, mapping, {
        plan: String(fields.get('plan') ?? ''),
        portfolio: String(fields.get('portfolio') ?? ''),
        nickname: String(fields.get('nickname') ?? ''),
      }, loaded.source));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not preview these statements.');
    }
  }

  return (
    <section className="edu-panel" aria-labelledby="edu-csv">
      <h2 id="edu-csv">Import statement figures</h2>
      <p>Choose a CSV with one row per statement date for this portfolio. Use the figures as reported for each date.</p>
      <button type="button" className="edu-primary" disabled={busy || loading} onClick={() => fileInput.current?.click()}>
        {loaded ? 'Choose another CSV' : 'Choose statement CSV'}
      </button>
      <input ref={fileInput} type="file" accept=".csv,text/csv" aria-label="Statement CSV file" hidden disabled={busy || loading}
        onChange={(event) => void choose(event)} />
      <details className="edu-paste">
        <summary>Paste a statement table</summary>
        <label>Table with column headers
          <textarea rows={5} disabled={busy || loading} value={pasted} onChange={(event) => setPasted(event.target.value)}
            placeholder="Paste cells copied from a spreadsheet" />
        </label>
        <button type="button" disabled={busy || loading || !pasted.trim()} onClick={loadPasted}>Read pasted table</button>
      </details>
      {loading && <p role="status">Reading statement CSV…</p>}
      {loaded && <>
        <p role="status"><strong>{loaded.label}</strong> · {loaded.table.rows.length} {loaded.table.rows.length === 1 ? 'row' : 'rows'}</p>
        <form ref={planForm} onSubmit={(event) => event.preventDefault()} onChange={invalidate}>
          <fieldset disabled={busy}>
            <label>529 plan<input name="plan" required maxLength={120} defaultValue={defaults?.plan} /></label>
            <label>Plan portfolio<input name="portfolio" required maxLength={120} defaultValue={defaults?.portfolio} /></label>
            <label>Beneficiary nickname (optional)<input name="nickname" maxLength={80} defaultValue={defaults?.nickname} /></label>
          </fieldset>
          <h3>Map statement columns</h3>
          <p>Choose the header for each field. Leave missing figures unassigned. Amounts use the selected account’s USD currency.</p>
          <fieldset disabled={busy}>
            {statementColumns.map(({ key, label }) => (
              <label key={key}>{label}
                <select aria-label={label} value={mapping[key] ?? ''} onChange={(event) => {
                  setMapping({ ...mapping, [key]: event.target.value });
                  setError('');
                }}>
                  <option value="">{key === 'date' ? 'Choose date column' : 'Unassigned'}</option>
                  {loaded.table.headers.map((header) => <option key={header} value={header}>{header}</option>)}
                </select>
              </label>
            ))}
          </fieldset>
          <button type="button" className="edu-primary" disabled={busy} onClick={previewMapping}>Preview import</button>
        </form>
      </>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
