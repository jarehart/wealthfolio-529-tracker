import { useRef, useState, type ChangeEvent } from 'react';
import type { readStatementPdf } from './pdf-reader.ts';
import { StatementEntry } from './statement-entry.tsx';
import { readPastedStatementRows, suggestStatementFigures, type StatementTextRow } from './statement-text.ts';
import type { Statement } from './statement.ts';

type StatementDocument = {
  label: string;
  source: 'PDF statement' | 'Pasted statement text';
  rows: StatementTextRow[];
  revision: number;
};

export function StatementPdfImport({ defaults, readPdf, busy, preview, invalidate }: {
  defaults?: Pick<Statement, 'plan' | 'portfolio' | 'nickname'>;
  readPdf: (file: File) => ReturnType<typeof readStatementPdf>;
  busy: boolean;
  preview: (statement: Statement) => void;
  invalidate: () => void;
}) {
  const [document, setDocument] = useState<StatementDocument | null>(null);
  const [loading, setLoading] = useState(false);
  const [pasted, setPasted] = useState('');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const revision = useRef(0);

  function showDocument(rows: StatementTextRow[], label: string, source: StatementDocument['source']) {
    setDocument({ label, rows, source, revision: ++revision.current });
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setDocument(null);
    invalidate();
    setError('');
    setLoading(true);
    try {
      showDocument(await readPdf(file), file.name, 'PDF statement');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not read this PDF statement.');
    } finally {
      setLoading(false);
    }
  }

  function loadPasted() {
    invalidate();
    setError('');
    showDocument(readPastedStatementRows(pasted), 'Pasted statement text', 'Pasted statement text');
    setPasted('');
  }

  return (
    <section className="edu-panel" aria-labelledby="edu-pdf">
      <h2 id="edu-pdf">Read a PDF statement</h2>
      <p>Choose a statement with selectable text. Review the figures against the PDF before saving.</p>
      <button type="button" className="edu-primary" disabled={busy || loading}
        onClick={() => fileInput.current?.click()}>{document ? 'Choose another PDF' : 'Choose statement PDF'}</button>
      <input ref={fileInput} type="file" accept=".pdf,application/pdf" aria-label="Statement PDF file" hidden
        disabled={busy || loading} onChange={(event) => void choose(event)} />
      <details className="edu-paste">
        <summary>Paste rows from a statement</summary>
        <label>Statement rows
          <textarea rows={5} maxLength={180_000} disabled={busy || loading} value={pasted}
            onChange={(event) => setPasted(event.target.value)} placeholder="Paste the text or numbers you can copy" />
        </label>
        <button type="button" disabled={busy || loading || !pasted.trim()} onClick={loadPasted}>Read pasted rows</button>
      </details>
      {loading && <p role="status">Reading statement PDF locally…</p>}
      {document && <>
        <p role="status"><strong>{document.label}</strong></p>
        <h3>Check the statement figures</h3>
        <p>When a label or value is missing or unclear, fill the field from the original statement or leave it blank.</p>
        <details className="edu-paste">
          <summary>Show statement text</summary>
          <pre className="edu-statement-text" tabIndex={0}>{document.rows.map(({ text, page }, index, rows) =>
            (index === 0 || rows[index - 1].page !== page ? `Page ${page}\n` : '') + text).join('\n')}</pre>
        </details>
        <StatementEntry key={document.revision} defaults={{
          plan: defaults?.plan, portfolio: defaults?.portfolio, nickname: defaults?.nickname,
          ...suggestStatementFigures(document.rows),
        }} source={document.source} busy={busy} preview={preview} invalidate={invalidate} />
      </>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
