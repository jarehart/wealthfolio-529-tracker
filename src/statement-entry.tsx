import { useRef, useState } from 'react';
import { decimalText, statementSchema, type Statement } from './statement.ts';

export function StatementEntry({ defaults, source, busy, preview, invalidate }: {
  defaults?: Partial<Statement>;
  source?: 'PDF statement' | 'Pasted statement text';
  busy: boolean;
  preview: (statement: Statement) => void;
  invalidate: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState('');

  function previewForm() {
    const form = formRef.current;
    if (!form?.reportValidity()) return;
    invalidate();
    setError('');
    const entries = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, String(value).trim()]));
    for (const field of ['unitPrice', 'costBasis', 'contributions', 'reportedValue']) {
      entries[field] = decimalText(entries[field], true);
    }
    entries.units = decimalText(entries.units);
    if (!entries.reportedValue) delete entries.reportedValue;
    const result = statementSchema.safeParse(entries);
    if (!result.success) {
      setError('Enter a valid date, plan and portfolio. Use up to eight decimal places for units and unit price, and two for statement value, cost and contributions.');
      return;
    }
    if (source && ![result.data.units, result.data.unitPrice, result.data.reportedValue,
      result.data.costBasis, result.data.contributions].some(Boolean)) {
      setError('Enter at least one figure from the statement.');
      return;
    }
    preview(result.data);
  }

  return (
    <form ref={formRef} onSubmit={(event) => event.preventDefault()} onChange={invalidate}>
      <fieldset disabled={busy}>
        <label>Statement date<input required name="date" type="date" defaultValue={defaults?.date} /></label>
        <label>Beneficiary nickname (optional)<input name="nickname" maxLength={80} defaultValue={defaults?.nickname} /></label>
        <label>529 plan<input required name="plan" maxLength={120} defaultValue={defaults?.plan} /></label>
        <label>Plan portfolio<input required name="portfolio" maxLength={120} defaultValue={defaults?.portfolio} /></label>
        <label>Units<input name="units" inputMode="decimal" defaultValue={defaults?.units} /></label>
        <label>Unit price (USD)<input name="unitPrice" inputMode="decimal" defaultValue={defaults?.unitPrice} /></label>
        <label>Reported statement value (USD)<input name="reportedValue" inputMode="decimal" defaultValue={defaults?.reportedValue} /></label>
        <label>Known cost basis (USD)<input name="costBasis" inputMode="decimal" defaultValue={defaults?.costBasis} /></label>
        <label>Statement contributions (USD)<input name="contributions" inputMode="decimal" defaultValue={defaults?.contributions} /></label>
        {source ? <input type="hidden" name="source" value={source} /> :
          <label>Source<input required name="source" maxLength={120} defaultValue={defaults?.source ?? 'Plan statement'} /></label>}
      </fieldset>
      <button type="button" onClick={previewForm} disabled={busy}>Preview statement</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
