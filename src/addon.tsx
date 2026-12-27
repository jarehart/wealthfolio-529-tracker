import type { AddonContext } from '@wealthfolio/addon-sdk';
import { useEffect, useState } from 'react';
import { Attribution } from '../shared/attribution.tsx';
import { readStatementPdf } from './pdf-reader.ts';
import { StatementEntry } from './statement-entry.tsx';
import { StatementImport } from './statement-import.tsx';
import { StatementPdfImport } from './statement-pdf-import.tsx';
import { formatUsd, reconcileValue, statementHistory, statementValues, updateStatementHistory, type Statement } from './statement.ts';
import './addon.css';

type ReadAccounts = AddonContext['api']['accounts']['getAll'];
type Storage = AddonContext['api']['storage'];
type ReadPdf = (file: File) => ReturnType<typeof readStatementPdf>;
type StatementPreview = { kind: 'manual' | 'import'; statements: Statement[] };
type PreviewRow = { statement: Statement; status: 'Already saved' | 'Replace saved date' | 'New date' };

function savedStatements(value: string | null) {
  return value === null ? [] : statementHistory.parse(JSON.parse(value));
}

function sameStatement(left?: Statement, right?: Statement) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function StatementSummary({ statement }: { statement: Statement }) {
  const { value, cost, contributions, growth } = statementValues(statement);
  const { differs, calculated } = reconcileValue(statement);
  return (
    <>
      <p className="edu-muted">{statement.plan} · {statement.portfolio}{statement.nickname && ` · ${statement.nickname}`}</p>
      <p>As of <time dateTime={statement.date}>{statement.date}</time> · {statement.source}</p>
      <dl className="edu-metrics">
        <div><dt>Statement value</dt><dd>{formatUsd(value)}</dd></div>
        <div><dt>Known cost basis</dt><dd>{formatUsd(cost)}</dd></div>
        <div><dt>Unrealized gain or loss</dt><dd>{formatUsd(growth)}</dd></div>
        <div><dt>Statement contributions</dt><dd>{formatUsd(contributions)}</dd></div>
      </dl>
      <p className="edu-muted">{statement.units ? `${statement.units} units` : 'Units unavailable'} · {
        statement.unitPrice ? `$${statement.unitPrice} per unit` : 'Unit price unavailable'}</p>
      {differs && <p className="edu-muted">Showing the reported statement value. Units × unit price gives {formatUsd(calculated)}.</p>}
    </>
  );
}

function ImportPreview({ rows }: { rows: PreviewRow[] }) {
  const [{ statement }] = rows;
  return (
    <>
      <p>{statement.plan} · {statement.portfolio}{statement.nickname && ` · ${statement.nickname}`}</p>
      <div className="edu-table" role="region" aria-label="Scrollable statement rows" tabIndex={0}>
        <table aria-label="Statement figures">
          <thead><tr>
            <th scope="col">Date</th><th scope="col">Contributions</th><th scope="col">Units held</th>
            <th scope="col">Known cost basis</th><th scope="col">Unit price</th>
            <th scope="col">Reported value</th><th scope="col">Units × price</th><th scope="col">Result</th>
          </tr></thead>
          <tbody>
            {rows.map(({ statement: item, status }) => {
              const { cost, contributions } = statementValues(item);
              const { calculated, reported, differs } = reconcileValue(item);
              return <tr key={item.date}>
                <th scope="row">{item.date}</th><td>{formatUsd(contributions)}</td><td>{item.units || 'Unavailable'}</td>
                <td>{formatUsd(cost)}</td><td>{item.unitPrice ? `$${item.unitPrice}` : 'Unavailable'}</td>
                <td>{formatUsd(reported)}</td><td>{formatUsd(calculated)}</td>
                <td>{status}{differs && <div className="edu-muted">Values differ</div>}</td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function AccountStatements({ account, storage, readPdf }: {
  account: { id: string; name: string }; storage: Storage; readPdf: ReadPdf;
}) {
  const key = `529-statements-v1:${account.id}`;
  const [records, setRecords] = useState<Statement[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'import' | 'pdf' | 'manual'>('import');
  const [preview, setPreview] = useState<StatementPreview | null>(null);
  const [acceptDifferences, setAcceptDifferences] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const latest = records[0];
  const existingByDate = new Map(records.map((item) => [item.date, item]));
  const rows: PreviewRow[] = preview?.statements.map((statement) => {
    const saved = existingByDate.get(statement.date);
    return {
      statement,
      status: sameStatement(saved, statement) ? 'Already saved' : saved ? 'Replace saved date' : 'New date',
    };
  }) ?? [];
  const pending = rows.filter(({ status }) => status !== 'Already saved');
  const replacements = pending.filter(({ status }) => status === 'Replace saved date').length;
  const hasDifferences = pending.some(({ statement }) => reconcileValue(statement).differs);

  useEffect(() => {
    let current = true;
    void storage.get(key).then((value) => {
      if (!current) return;
      setRecords(savedStatements(value));
      setLoaded(true);
    }).catch(() => {
      if (current) setError('Could not load the saved statements for this account.');
    });
    return () => { current = false; };
  }, [key, storage]);

  function invalidatePreview() {
    setPreview(null);
    setAcceptDifferences(false);
    setNotice('');
    setError('');
  }

  function changeMode(next: typeof mode) {
    if (next === mode) return;
    invalidatePreview();
    setMode(next);
  }

  function previewStatement(statement: Statement) {
    setPreview({ kind: 'manual', statements: [statement] });
  }

  async function saveStatement() {
    if (!preview || busy || !pending.length || (hasDifferences && !acceptDifferences)) return;
    setBusy(true);
    setError('');
    try {
      const current = savedStatements(await storage.get(key));
      const currentByDate = new Map(current.map((item) => [item.date, item]));
      const changed = pending.some(({ statement: { date } }) =>
        !sameStatement(currentByDate.get(date), existingByDate.get(date)));
      if (changed) {
        setRecords(current);
        invalidatePreview();
        setError('Saved statements changed. Preview your statements again before saving.');
        return;
      }
      const next = updateStatementHistory(current, pending.map(({ statement }) => statement));
      await storage.set(key, JSON.stringify(next));
      setRecords(next);
      invalidatePreview();
      setNotice(pending.length === 1 ? 'Statement saved.' : `${pending.length} statements saved.`);
    } catch {
      setError('Could not save this statement.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {latest && <section className="edu-panel" aria-label="Latest statement">
        <h2>Latest statement</h2>
        <StatementSummary statement={latest} />
      </section>}
      {records.length > 1 && (
        <details className="edu-panel">
          <summary>Earlier statements</summary>
          <ul>
            {records.slice(1).map((statement) => <li key={statement.date}>{statement.date} · {statement.portfolio} · {formatUsd(statementValues(statement).value)}</li>)}
          </ul>
        </details>
      )}
      {loaded && <div className="edu-modes" role="group" aria-label="Statement entry">
        <button type="button" aria-pressed={mode === 'import'} disabled={busy} onClick={() => changeMode('import')}>Import statement</button>
        <button type="button" aria-pressed={mode === 'pdf'} disabled={busy} onClick={() => changeMode('pdf')}>Import PDF</button>
        <button type="button" aria-pressed={mode === 'manual'} disabled={busy} onClick={() => changeMode('manual')}>Enter manually</button>
      </div>}
      {loaded && mode === 'import' && <StatementImport defaults={latest} busy={busy}
        invalidate={invalidatePreview} preview={(statements) => setPreview({ kind: 'import', statements })} />}
      {loaded && mode === 'pdf' && <StatementPdfImport defaults={latest} busy={busy} readPdf={readPdf}
        invalidate={invalidatePreview} preview={previewStatement} />}
      {loaded && mode === 'manual' && <section className="edu-panel" aria-labelledby="edu-statement">
        <h2 id="edu-statement">Enter a statement</h2>
        <p>Enter the reported value, units, or unit price as available for the same date. Leave unavailable figures blank.</p>
        <StatementEntry key={latest?.date} defaults={{
          plan: latest?.plan, portfolio: latest?.portfolio, nickname: latest?.nickname, source: latest?.source,
        }} busy={busy} preview={previewStatement} invalidate={invalidatePreview} />
      </section>}
      {preview && <section className="edu-panel" aria-label="Statement preview">
        <h2>Statement preview</h2>
        <p>Statement history for <strong>{account.name}</strong></p>
        {preview.kind === 'import' ? <ImportPreview rows={rows} /> : <StatementSummary statement={preview.statements[0]} />}
        {hasDifferences && <label className="edu-check">
          <input type="checkbox" checked={acceptDifferences} disabled={busy}
            onChange={(event) => setAcceptDifferences(event.target.checked)} />
          Use the reported statement value where it differs from units × price.
        </label>}
        {!pending.length ? <p role="status">These statements are already saved.</p> :
          <button type="button" className="edu-primary" disabled={busy || (hasDifferences && !acceptDifferences)}
            onClick={() => void saveStatement()}>
            {pending.length === 1 ? (replacements ? 'Replace saved statement for this date' : 'Save statement')
              : (replacements ? `Save ${pending.length} statements, replacing ${replacements}` : `Save ${pending.length} statements`)}
          </button>}
        <button type="button" disabled={busy} onClick={invalidatePreview}>Cancel</button>
      </section>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

function EducationTracker({ readAccounts, storage, readPdf }: { readAccounts: ReadAccounts; storage: Storage; readPdf: ReadPdf }) {
  const [accounts, setAccounts] = useState<Awaited<ReturnType<ReadAccounts>> | null>(null);
  const [accountId, setAccountId] = useState('');
  const [failed, setFailed] = useState(false);
  const selected = accounts?.find(({ id }) => id === accountId);
  useEffect(() => {
    let current = true;
    void readAccounts().then((rows) => {
      if (current) setAccounts(rows.filter(({ accountType, currency, isArchived }) =>
        accountType === 'SECURITIES' && currency === 'USD' && !isArchived));
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [readAccounts]);

  return (
    <main className="education-529">
      <h1>529 Education Tracker</h1>
      <p className="edu-muted">Keep a dated record of your plan statements alongside an existing Wealthfolio account.</p>
      {accounts?.length ? (
        <label className="edu-account">Wealthfolio account
          <select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
            <option value="">Choose a USD investment account</option>
            {accounts.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      ) : failed ? <p role="alert">Could not read accounts in this profile.</p>
        : accounts ? <p>Add a USD investment account in Wealthfolio to track a plan statement here.</p>
          : <p role="status">Reading Wealthfolio accounts…</p>}
      {selected && <AccountStatements key={selected.id} account={selected} storage={storage} readPdf={readPdf} />}
      <Attribution />
    </main>
  );
}

export default function enable(ctx: AddonContext) {
  const readAccounts: ReadAccounts = () => ctx.api.accounts.getAll();
  ctx.router.add({
    id: 'education-529',
    path: '/addons/family-toolkit-education-529',
    title: '529 Education Tracker',
    component: () => <EducationTracker readAccounts={readAccounts} storage={ctx.api.storage} readPdf={readStatementPdf} />,
  });
}
